const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_PATTERN = /^\d{6}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidAuthEmail(email: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(email));
}

export function isValidOtpCode(code: string): boolean {
  return OTP_PATTERN.test(code.trim());
}

export interface PasswordPolicyCheck {
  label: string;
  met: boolean;
}

export function getPasswordPolicyChecks(password: string): PasswordPolicyCheck[] {
  return [
    { label: "At least 8 characters", met: password.length >= 8 },
    { label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { label: "One lowercase letter", met: /[a-z]/.test(password) },
    { label: "One number", met: /\d/.test(password) },
    { label: "One special character", met: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function getPasswordPolicyError(password: string): string | null {
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  const unmet = getPasswordPolicyChecks(password)
    .filter((rule) => !rule.met)
    .map((rule) => rule.label.toLowerCase());
  if (unmet.length === 0) return null;
  return `Password must include ${unmet.join(", ")}.`;
}

/**
 * Prevent open redirects by allowing only same-origin relative paths
 * outside authentication screens.
 */
export function sanitizeRedirectPath(nextPath: string | null | undefined): string {
  if (!nextPath) return "/";
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  const authPrefixes = [
    "/login",
    "/register",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
  ];
  const pathname = trimmed.split("?")[0] ?? "/";
  if (authPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return "/";
  }
  return trimmed;
}
