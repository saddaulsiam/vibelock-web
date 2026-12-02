import { beforeEach, describe, expect, it, vi } from "vitest";

const mockVerifyIdToken = vi.hoisted(() => vi.fn());
const mockEncode = vi.hoisted(() => vi.fn());
const mockIsCustomerSuspended = vi.hoisted(() => vi.fn());
const mockCheckRateLimit = vi.hoisted(() => vi.fn());
const mockGetIp = vi.hoisted(() => vi.fn());
const mockCheckLoginRateLimit = vi.hoisted(() => vi.fn());
const mockClearLoginRateLimit = vi.hoisted(() => vi.fn());

const mockPrisma = vi.hoisted(() => ({
  account: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  session: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken = mockVerifyIdToken;
  },
}));

vi.mock("next-auth/jwt", () => ({
  encode: mockEncode,
}));

vi.mock("@/lib/config/env", () => ({
  env: {
    AUTH_GOOGLE_ID: "google-client-id-123.apps.googleusercontent.com",
    AUTH_SECRET: "test-auth-secret-at-least-32-chars-long",
  },
}));

vi.mock("@/lib/prisma/client", () => ({
  default: mockPrisma,
}));

vi.mock("@/lib/auth/suspension", () => ({
  isCustomerSuspended: mockIsCustomerSuspended,
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getIp: mockGetIp,
  checkLoginRateLimit: mockCheckLoginRateLimit,
  clearLoginRateLimit: mockClearLoginRateLimit,
}));

import { POST } from "@/app/api/auth/google-onetap/route";

function makeRequest(
  body: unknown,
  url = "http://localhost:3000/api/auth/google-onetap",
  headers: Record<string, string> = {}
) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/google-onetap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsCustomerSuspended.mockResolvedValue(false);
    mockGetIp.mockResolvedValue("203.0.113.10");
    mockCheckRateLimit.mockResolvedValue(undefined);
    mockCheckLoginRateLimit.mockResolvedValue(undefined);
    mockClearLoginRateLimit.mockResolvedValue(undefined);
    mockEncode.mockResolvedValue("encoded-jwt-session-token");
    mockPrisma.session.create.mockResolvedValue({ id: "sess-1" });
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => unknown) =>
      fn(mockPrisma)
    );
  });

  it("rejects missing credential with 400", async () => {
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(400);
  });

  it("rejects invalid Google ID token with 401", async () => {
    mockVerifyIdToken.mockRejectedValue(new Error("Invalid token"));
    const res = await POST(makeRequest({ credential: "bad-token" }));
    expect(res.status).toBe(401);
  });

  it("rejects unverified Google email with 401", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-1",
        email: "user@gmail.com",
        email_verified: false,
      }),
    });

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(401);
  });

  it("signs in existing Google-linked user and sets HTTP-only Auth.js session cookie", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-1",
        email: "user@gmail.com",
        email_verified: true,
        name: "Google User",
        picture: "https://lh3.googleusercontent.com/a/avatar.png",
      }),
    });
    mockPrisma.account.findUnique.mockResolvedValue({
      user: {
        id: "user-1",
        email: "user@gmail.com",
        name: "Google User",
        image: "https://lh3.googleusercontent.com/a/avatar.png",
        role: "CUSTOMER",
        emailVerified: new Date(),
        isActive: true,
      },
    });

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(200);
    expect(mockVerifyIdToken).toHaveBeenCalledWith({
      idToken: "valid-token",
      audience: "google-client-id-123.apps.googleusercontent.com",
    });
    expect(mockPrisma.session.create).toHaveBeenCalledTimes(1);
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toContain("authjs.session-token=encoded-jwt-session-token");
    expect(setCookie.toLowerCase()).toContain("httponly");
  });

  it("creates new CUSTOMER user and linked Google Account on first One Tap login", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-new",
        email: "newuser@gmail.com",
        email_verified: true,
        name: "New User",
        picture: "https://lh3.googleusercontent.com/a/new.png",
      }),
    });
    mockPrisma.account.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockResolvedValue({
      id: "user-new",
      email: "newuser@gmail.com",
      name: "New User",
      image: "https://lh3.googleusercontent.com/a/new.png",
      role: "CUSTOMER",
      emailVerified: new Date(),
      isActive: true,
    });

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(200);
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "newuser@gmail.com",
          role: "CUSTOMER",
        }),
      })
    );
    expect(mockPrisma.account.create).toHaveBeenCalledWith({
      data: {
        userId: "user-new",
        type: "oauth",
        provider: "google",
        providerAccountId: "google-sub-new",
      },
    });
  });

  it("blocks automatic linking to an existing unlinked email account (409)", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-unlinked",
        email: "existing@example.com",
        email_verified: true,
      }),
    });
    mockPrisma.account.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue({ id: "existing-user-id" });

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(409);
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
  });

  it("rejects deactivated or suspended users with 403", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-disabled",
        email: "disabled@gmail.com",
        email_verified: true,
      }),
    });
    mockPrisma.account.findUnique.mockResolvedValue({
      user: {
        id: "user-disabled",
        email: "disabled@gmail.com",
        name: "Disabled User",
        image: null,
        role: "CUSTOMER",
        emailVerified: new Date(),
        isActive: false,
      },
    });

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(403);
    expect(mockPrisma.session.create).not.toHaveBeenCalled();
  });

  it("rate-limits by IP before calling verifyIdToken to prevent invalid-token abuse", async () => {
    mockGetIp.mockResolvedValue("198.51.100.42");
    mockCheckRateLimit.mockRejectedValue(new Error("RATE_LIMIT_EXCEEDED"));

    const res = await POST(makeRequest({ credential: "invalid-spam-token" }));
    expect(res.status).toBe(429);
    expect(mockCheckRateLimit).toHaveBeenCalledWith("loginIp", "198.51.100.42", { skipIp: true });
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
  });

  it("preserves email-based rate limiting after valid token verification", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-1",
        email: "user@gmail.com",
        email_verified: true,
      }),
    });
    mockCheckLoginRateLimit.mockRejectedValue(new Error("RATE_LIMIT_EXCEEDED"));

    const res = await POST(makeRequest({ credential: "valid-token" }));
    expect(res.status).toBe(429);
    expect(mockCheckLoginRateLimit).toHaveBeenCalledWith("user@gmail.com");
  });

  it("issues __Secure-authjs.session-token when x-forwarded-proto is https", async () => {
    mockVerifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: "google-sub-1",
        email: "user@gmail.com",
        email_verified: true,
        name: "Google User",
      }),
    });
    mockPrisma.account.findUnique.mockResolvedValue({
      user: {
        id: "user-1",
        email: "user@gmail.com",
        name: "Google User",
        image: null,
        role: "CUSTOMER",
        emailVerified: new Date(),
        isActive: true,
      },
    });

    const res = await POST(
      makeRequest({ credential: "valid-token" }, "http://internal-host/api/auth/google-onetap", {
        "x-forwarded-proto": "https, http",
      })
    );

    expect(res.status).toBe(200);
    expect(mockEncode).toHaveBeenCalledWith(
      expect.objectContaining({
        salt: "__Secure-authjs.session-token",
      })
    );
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toContain("__Secure-authjs.session-token=encoded-jwt-session-token");
    expect(setCookie.toLowerCase()).toContain("secure");
  });

  it("issues __Secure-authjs.session-token when AUTH_URL is https", async () => {
    const prevAuthUrl = process.env.AUTH_URL;
    process.env.AUTH_URL = "https://vibelock.bd";

    try {
      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: "google-sub-1",
          email: "user@gmail.com",
          email_verified: true,
          name: "Google User",
        }),
      });
      mockPrisma.account.findUnique.mockResolvedValue({
        user: {
          id: "user-1",
          email: "user@gmail.com",
          name: "Google User",
          image: null,
          role: "CUSTOMER",
          emailVerified: new Date(),
          isActive: true,
        },
      });

      const res = await POST(
        makeRequest({ credential: "valid-token" }, "http://localhost:3000/api/auth/google-onetap")
      );

      expect(res.status).toBe(200);
      expect(mockEncode).toHaveBeenCalledWith(
        expect.objectContaining({
          salt: "__Secure-authjs.session-token",
        })
      );
      const setCookie = res.headers.get("set-cookie") || "";
      expect(setCookie).toContain("__Secure-authjs.session-token=encoded-jwt-session-token");
    } finally {
      if (prevAuthUrl === undefined) {
        delete process.env.AUTH_URL;
      } else {
        process.env.AUTH_URL = prevAuthUrl;
      }
    }
  });
});
