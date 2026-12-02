import { isCustomerSuspended } from "@/lib/auth/suspension";
import { env } from "@/lib/config/env";
import prisma from "@/lib/prisma/client";
import {
  checkLoginRateLimit,
  checkRateLimit,
  clearLoginRateLimit,
  getIp,
} from "@/lib/security/rate-limit";
import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import { encode } from "next-auth/jwt";
import { NextResponse } from "next/server";

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days (matches Auth.js session lifetime)

export async function POST(request: Request) {
  const googleClientId = env.AUTH_GOOGLE_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!googleClientId) {
    return NextResponse.json({ error: "Google sign-in is not configured." }, { status: 503 });
  }

  let body: { credential?: unknown } | null = null;
  try {
    body = (await request.json()) as { credential?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const credential = typeof body?.credential === "string" ? body.credential.trim() : "";
  if (!credential) {
    return NextResponse.json({ error: "Missing Google credential token." }, { status: 400 });
  }

  // 1. Pre-verification per-IP rate limiting (defense against invalid-token request abuse)
  const resolvedIp = await getIp(request.headers);
  if (resolvedIp && resolvedIp !== "unknown") {
    try {
      await checkRateLimit("loginIp", resolvedIp, { skipIp: true });
    } catch (err) {
      if (err instanceof Error && err.message === "RATE_LIMIT_EXCEEDED") {
        return NextResponse.json(
          { error: "Too many sign-in attempts. Please try again later." },
          { status: 429 }
        );
      }
    }
  }

  // 2. Verify Google ID token signature, expiry, issuer, and audience
  let payload;
  try {
    const client = new OAuth2Client(googleClientId);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: googleClientId,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.warn("[GoogleOneTap] ID token verification failed:", err);
    return NextResponse.json({ error: "Invalid Google credential." }, { status: 401 });
  }

  if (!payload?.sub || !payload?.email || !payload.email_verified) {
    return NextResponse.json({ error: "Google account email must be verified." }, { status: 401 });
  }

  const normalizedEmail = payload.email.toLowerCase();
  const googleSub = payload.sub;

  // 2. Enforce login rate limit consistent with Credentials flow
  try {
    await checkLoginRateLimit(normalizedEmail);
  } catch (err) {
    if (err instanceof Error && err.message === "RATE_LIMIT_EXCEEDED") {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please try again later." },
        { status: 429 }
      );
    }
  }

  try {
    // 3. Reuse existing Google-linked Account or safely create User + Account
    const existingAccount = await prisma.account.findUnique({
      where: {
        provider_providerAccountId: {
          provider: "google",
          providerAccountId: googleSub,
        },
      },
      include: { user: true },
    });

    let user = existingAccount?.user ?? null;

    if (!user) {
      const existingEmailUser = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      // Match allowDangerousEmailAccountLinking: false in src/auth.ts
      if (existingEmailUser) {
        return NextResponse.json(
          {
            error:
              "An account with this email already exists. Please sign in using your original method.",
          },
          { status: 409 }
        );
      }

      user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email: normalizedEmail,
            name: payload.name?.trim() || normalizedEmail.split("@")[0],
            image: payload.picture || null,
            emailVerified: new Date(),
            role: "CUSTOMER",
          },
        });

        await tx.account.create({
          data: {
            userId: createdUser.id,
            type: "oauth",
            provider: "google",
            providerAccountId: googleSub,
          },
        });

        return createdUser;
      });
    }

    // 4. Enforce user deactivation & suspension policies
    if (user.isActive === false || (await isCustomerSuspended(user.id))) {
      return NextResponse.json(
        { error: "This account has been suspended or deactivated." },
        { status: 403 }
      );
    }

    // 5. Issue Auth.js database-backed Session + JWT cookie (matching src/auth.ts jwt() callback)
    const sessionId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

    await prisma.session.create({
      data: {
        id: sessionId,
        sessionToken,
        userId: user.id,
        expires,
      },
    });

    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const useSecureCookies =
      request.url.startsWith("https://") ||
      process.env.AUTH_URL?.startsWith("https://") ||
      forwardedProto === "https";
    const cookieName = useSecureCookies ? "__Secure-authjs.session-token" : "authjs.session-token";

    const jwtToken = await encode({
      token: {
        sub: user.id,
        id: user.id,
        name: user.name,
        email: user.email,
        picture: user.image,
        role: user.role,
        emailVerified: user.emailVerified,
        sessionToken,
        currentSessionId: sessionId,
      },
      secret: env.AUTH_SECRET,
      salt: cookieName,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    try {
      await clearLoginRateLimit(normalizedEmail);
    } catch {
      // Non-blocking
    }

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

    response.cookies.set(cookieName, jwtToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: useSecureCookies,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return response;
  } catch (err) {
    console.error("[GoogleOneTap] Sign-in error:", err);
    return NextResponse.json(
      { error: "Failed to complete Google One Tap sign-in." },
      { status: 500 }
    );
  }
}
