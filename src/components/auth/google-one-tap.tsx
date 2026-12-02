"use client";

import { useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GooglePromptMomentNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    use_fedcm_for_prompt?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  prompt: (momentListener?: (notification: GooglePromptMomentNotification) => void) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

export interface GoogleOneTapProps {
  clientId?: string;
  isAuthenticated: boolean;
  nonce?: string;
  redirectTo?: string;
}

let gsiInitialized = false;

export function GoogleOneTap({
  clientId,
  isAuthenticated,
  nonce,
  redirectTo,
}: GoogleOneTapProps) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const effectiveClientId = clientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  const handleCredentialResponse = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (!response?.credential || submittingRef.current) return;
      submittingRef.current = true;

      try {
        const res = await fetch("/api/auth/google-onetap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: response.credential }),
        });

        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          toast.error(data?.error || "Could not sign in with Google One Tap.");
          return;
        }

        if (redirectTo) {
          router.push(redirectTo);
        }
        router.refresh();
      } catch {
        toast.error("Network error during Google One Tap sign-in.");
      } finally {
        submittingRef.current = false;
      }
    },
    [redirectTo, router]
  );

  const initializeAndPrompt = useCallback(() => {
    if (isAuthenticated || !effectiveClientId) return;
    const gsi = window.google?.accounts?.id;
    if (!gsi) return;

    try {
      if (!gsiInitialized) {
        gsiInitialized = true;
        gsi.initialize({
          client_id: effectiveClientId,
          callback: handleCredentialResponse,
          use_fedcm_for_prompt: typeof window !== "undefined" && window.location.protocol === "https:",
          cancel_on_tap_outside: true,
        });
      }

      gsi.prompt();
    } catch {
      gsiInitialized = false;
    }
  }, [effectiveClientId, handleCredentialResponse, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated || !effectiveClientId) return;
    if (window.google?.accounts?.id) {
      initializeAndPrompt();
    }
    return () => {
      try {
        window.google?.accounts?.id?.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [effectiveClientId, initializeAndPrompt, isAuthenticated]);

  if (isAuthenticated || !effectiveClientId) {
    return null;
  }

  return (
    <Script
      src="https://accounts.google.com/gsi/client"
      strategy="afterInteractive"
      nonce={nonce}
      onLoad={initializeAndPrompt}
    />
  );
}
