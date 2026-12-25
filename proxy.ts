import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sanitizeRedirectPath } from "@/features/auth/utils/validation";

const SESSION_COOKIE_NAME = "buzzflow_session";

const AUTH_ROUTES = [
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
];

const PROTECTED_PREFIXES = [
  "/customers",
  "/invoices",
  "/payments",
  "/meetings",
  "/tasks",
  "/analytics",
  "/automation",
];

function isProtectedPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

/**
 * Next.js 16 Proxy — optimistic cookie presence check for protected routes.
 *
 * IMPORTANT: Cookie presence alone is NOT authorization. Every protected page
 * and API request is still verified server-side via FastAPI `GET /auth/me`
 * and workspace membership checks in `AuthProvider` / backend dependencies.
 *
 * Disabled automatically only when no backend API URL is configured (unless
 * `AUTH_ENFORCE_PROXY=true`) so local mock-data UI previews remain accessible.
 */
export function proxy(request: NextRequest) {
  const enforce =
    process.env.AUTH_ENFORCE_PROXY === "true" ||
    (process.env.AUTH_ENFORCE_PROXY !== "false" &&
      Boolean(process.env.NEXT_PUBLIC_API_URL));

  if (!enforce) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (isProtectedPath(pathname) && !hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    const nextTarget = sanitizeRedirectPath(`${pathname}${search}`);
    if (nextTarget !== "/") {
      loginUrl.searchParams.set("next", nextTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Note: Auth route redirects for already-authenticated users are performed
  // after `/auth/me` confirms the session is valid, avoiding redirect loops
  // if a browser holds a stale/revoked session cookie.
  if (isAuthRoute(pathname)) {
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
