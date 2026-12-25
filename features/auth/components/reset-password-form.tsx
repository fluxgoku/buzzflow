"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon } from "@/components/shared/icons";
import { ApiError } from "@/services/api-error";
import { authService } from "../services/auth-service";
import {
  getPasswordPolicyChecks,
  getPasswordPolicyError,
} from "../utils/validation";
import { AuthCard } from "./auth-card";
import { PasswordInput } from "./password-input";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";

  const [token] = useState(urlToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);

  // Strip reset token from the browser address bar after capturing it in state
  // so it is not leaked in Referer headers or browser history screenshots.
  useEffect(() => {
    if (urlToken && typeof window !== "undefined") {
      window.history.replaceState({}, "", "/reset-password");
    }
  }, [urlToken]);

  const policyChecks = getPasswordPolicyChecks(newPassword);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const errors: Record<string, string> = {};
    if (!token || token.length < 16) {
      setError("Invalid or missing password reset token. Please request a new reset link.");
      return;
    }
    const pwError = getPasswordPolicyError(newPassword);
    if (pwError) {
      errors.new_password = pwError;
    }
    if (confirmPassword !== newPassword) {
      errors.confirm_password = "Passwords do not match.";
    }

    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await authService.resetPassword({
        token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setSuccess(response.message);
      window.setTimeout(() => {
        router.replace("/login?reset=success");
      }, 900);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to reset your password right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Choose a strong new password for your BuzzFlow account."
      footer={
        <>
          Need a fresh link?{" "}
          <Link href="/forgot-password" className="font-semibold text-accent hover:underline">
            Request password reset
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!token && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
          >
            This reset link is invalid or incomplete. Please request a new password reset link.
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

        <PasswordInput
          id="reset-new-password"
          label="New password"
          value={newPassword}
          disabled={submitting || !token}
          placeholder="Create a strong password"
          autoComplete="new-password"
          error={fieldErrors.new_password}
          onChange={(value) => {
            setNewPassword(value);
            if (fieldErrors.new_password) {
              setFieldErrors((prev) => ({ ...prev, new_password: "" }));
            }
          }}
        />

        <ul className="grid grid-cols-1 gap-1.5 rounded-xl border border-border bg-surface-subtle p-3 text-xs sm:grid-cols-2">
          {policyChecks.map((check) => (
            <li
              key={check.label}
              className={
                check.met
                  ? "flex items-center gap-1.5 font-medium text-success-fg"
                  : "flex items-center gap-1.5 text-muted"
              }
            >
              <CheckIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{check.label}</span>
            </li>
          ))}
        </ul>

        <PasswordInput
          id="reset-confirm-password"
          label="Confirm new password"
          value={confirmPassword}
          disabled={submitting || !token}
          placeholder="Re-enter your new password"
          autoComplete="new-password"
          error={fieldErrors.confirm_password}
          onChange={(value) => {
            setConfirmPassword(value);
            if (fieldErrors.confirm_password) {
              setFieldErrors((prev) => ({ ...prev, confirm_password: "" }));
            }
          }}
        />

        <button
          type="submit"
          disabled={submitting || !token}
          className="mt-2 flex w-full items-center justify-center rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? "Updating password..." : "Reset password"}
        </button>
      </form>
    </AuthCard>
  );
}
