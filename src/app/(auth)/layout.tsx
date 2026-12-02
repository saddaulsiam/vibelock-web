import { GoogleOneTap } from "@/components/auth/google-one-tap";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { env } from "@/lib/config/env";
import { headers } from "next/headers";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const [user, reqHeaders] = await Promise.all([getCurrentUser(), headers()]);
  const nonce = reqHeaders.get("x-nonce") ?? undefined;

  return (
    <div className="bg-vl-dark-900 text-vl-white-300 selection:bg-vl-cyan selection:text-vl-dark-900 min-h-screen antialiased">
      <GoogleOneTap
        clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || env.AUTH_GOOGLE_ID}
        isAuthenticated={Boolean(user)}
        nonce={nonce}
        redirectTo="/"
      />
      {children}
    </div>
  );
}
