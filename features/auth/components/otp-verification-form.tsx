"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/services/api-error";
import { authService } from "../services/auth-service";
import { isValidAuthEmail, isValidOtpCode, normalizeEmail } from "../utils/validation";
import { AuthCard } from "./auth-card";

const OTP_LENGTH = 6;
const DEFAULT_COOLDOWN = 60;

export function OtpVerificationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") ?? "";
  const delivery = searchParams.get("delivery");

  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialEmail ? DEFAULT_COOLDOWN : 0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const code = digits.join("");

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Handle multi-digit typing / autofill / paste inside a single box.
    const nextDigits = [...digits];
    cleaned
      .slice(0, OTP_LENGTH - index)
      .split("")
      .forEach((ch, offset) => {
        nextDigits[index + offset] = ch;
      });
    setDigits(nextDigits);
    setError(null);

    const nextFocus = Math.min(index + cleaned.length, OTP_LENGTH - 1);
    inputRefs.current[nextFocus]?.focus();
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    const nextDigits = Array(OTP_LENGTH).fill("");
    pasted.split("").forEach((ch, idx) => {
      nextDigits[idx] = ch;
    });
    setDigits(nextDigits);
    setError(null);
    inputRefs.current[Math.min(pasted.length - 1, OTP_LENGTH - 1)]?.focus();
  };

  const handleVerify = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const normalizedEmail = normalizeEmail(email);
    if (!isValidAuthEmail(normalizedEmail)) {
      setError("Please enter the valid email address used during registration.");
      return;
    }
    if (!isValidOtpCode(code)) {
      setError("Please enter all 6 digits of your verification code.");
      return;
    }

    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const response = await authService.verifyEmail({
        email: normalizedEmail,
        code,
      });
      setSuccess(response.message);
      window.setTimeout(() => {
        router.replace("/login?verified=success");
      }, 900);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to verify your code right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resending || cooldown > 0) return;
    const normalizedEmail = normalizeEmail(email);
    if (!isValidAuthEmail(normalizedEmail)) {
      setError("Enter a valid email address before requesting a new code.");
      return;
    }

    setError(null);
    setSuccess(null);
    setResending(true);
    try {
      const response = await authService.resendOtp({ email: normalizedEmail });
      setSuccess(response.message);
      setDigits(Array(OTP_LENGTH).fill(""));
      setCooldown(response.cooldown_seconds ?? DEFAULT_COOLDOWN);
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to resend verification code right now."
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthCard
      title="Verify your email"
      subtitle="Enter the 6-digit single-use verification code to activate your account."
      footer={
        <>
          Back to{" "}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleVerify} noValidate className="space-y-5">
        {delivery === "unconfigured" && (
          <div
            role="status"
            className="rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-xs leading-relaxed text-warning-fg"
          >
            SMTP email delivery is not configured in this environment. No email was sent;
            for local testing, configure SMTP or inspect the backend console when{" "}
            <code className="font-mono font-semibold">AUTH_DEV_LOG_CODES=true</code>.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-success-border bg-success-bg px-4 py-3 text-xs font-medium text-success-fg"
          >
            {success}
          </div>
        )}

        <div>
          <label htmlFor="otp-email" className="mb-1.5 block text-sm font-semibold">
            Email address
          </label>
          <input
            id="otp-email"
            type="email"
            autoComplete="email"
            disabled={submitting || resending}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold" id="otp-group-label">
            6-digit verification code
          </label>
          <div
            role="group"
            aria-labelledby="otp-group-label"
            className="grid grid-cols-6 gap-2 sm:gap-2.5"
          >
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                maxLength={OTP_LENGTH}
                disabled={submitting}
                value={digit}
                onChange={(event) => handleDigitChange(index, event.target.value)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                onPaste={handlePaste}
                className="h-12 w-full rounded-xl border border-border bg-surface-muted/40 text-center text-lg font-bold tracking-wider text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60 sm:h-14"
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            Tip: you can paste a full 6-digit code directly into any box.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting || code.length < OTP_LENGTH}
          className="flex w-full items-center justify-center rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? "Verifying..." : "Verify email"}
        </button>

        <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted">
          <span>Didn&apos;t receive a code?</span>
          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="font-semibold text-accent hover:underline disabled:cursor-not-allowed disabled:text-muted-subtle disabled:no-underline"
          >
            {resending
              ? "Sending..."
              : cooldown > 0
                ? `Resend in ${cooldown}s`
                : "Resend code"}
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
