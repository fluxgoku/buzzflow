"use client";

import Link from "next/link";
import { useState } from "react";
import { MailIcon } from "@/components/shared/icons";
import { ApiError } from "@/services/api-error";
import { authService } from "../services/auth-service";
import { isValidAuthEmail, normalizeEmail } from "../utils/validation";
import { AuthCard } from "./auth-card";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const normalized = normalizeEmail(email);
    if (!normalized || !isValidAuthEmail(normalized)) {
      setError("Please enter a valid email address.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const response = await authService.forgotPassword({ email: normalized });
      setConfirmation(response.message);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to process your request right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Forgot your password?"
      subtitle="Enter your email address and we'll send reset instructions if an account matches."
      footer={
        <>
          Remembered your password?{" "}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Back to sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
          >
            {error}
          </div>
        )}

        {confirmation ? (
          <div
            role="status"
            className="space-y-3 rounded-xl border border-success-border bg-success-bg px-4 py-4 text-sm text-success-fg"
          >
            <p className="font-medium">{confirmation}</p>
            <p className="text-xs opacity-90">
              For your security, reset links expire in 30 minutes and can only be used once.
            </p>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-semibold">
                Email address
              </label>
              <div className="relative">
                <MailIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-subtle" />
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  disabled={submitting}
                  value={email}
                  placeholder="name@company.com"
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full rounded-xl border border-border bg-surface-muted/40 py-3 pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65"
            >
              {submitting ? "Sending instructions..." : "Send reset instructions"}
            </button>
          </>
        )}
      </form>
    </AuthCard>
  );
}
