"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "../hooks/use-auth";
import { sanitizeRedirectPath } from "../utils/validation";

/**
 * Verifies live session state via `/auth/me` for dashboard routes whenever
 * backend authentication is enabled. Keeps local mock previews working when
 * `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_AUTH_ENABLED` are both unset.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { status, authEnabled } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!authEnabled) return;
    if (status === "unauthenticated") {
      const current = `${window.location.pathname}${window.location.search}`;
      const next = sanitizeRedirectPath(current);
      const target =
        next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";
      router.replace(target);
    }
  }, [authEnabled, status, router]);

  if (authEnabled && (status === "loading" || status === "unauthenticated")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-lg font-bold text-accent-foreground">
            B
          </div>
          <p className="text-sm font-medium text-muted">
            Verifying workspace session...
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
