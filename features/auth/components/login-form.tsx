"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { MailIcon } from "@/components/shared/icons";
import { ApiError } from "@/services/api-error";
import { useAuth } from "../hooks/use-auth";
import {
  isValidAuthEmail,
  normalizeEmail,
  sanitizeRedirectPath,
} from "../utils/validation";
import { AuthCard } from "./auth-card";
import { PasswordInput } from "./password-input";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, status } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const resetNotice = searchParams.get("reset") === "success";
  const verifiedNotice = searchParams.get("verified") === "success";
  const nextPath = sanitizeRedirectPath(searchParams.get("next"));

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(nextPath);
    }
  }, [status, nextPath, router]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextFieldErrors: { email?: string; password?: string } = {};
    const normalized = normalizeEmail(email);

    if (!normalized) {
      nextFieldErrors.email = "Email address is required.";
    } else if (!isValidAuthEmail(normalized)) {
      nextFieldErrors.email = "Please enter a valid email address.";
    }
    if (!password) {
      nextFieldErrors.password = "Password is required.";
    }

    setFieldErrors(nextFieldErrors);
    setError(null);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await login({
        email: normalized,
        password,
        remember_me: rememberMe,
      });
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError("Incorrect email or password.");
        } else if (err.status === 403 && err.message.toLowerCase().includes("verify")) {
          setError(err.message);
        } else {
          setError(err.message);
        }
      } else {
        setError("Unable to reach the authentication server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Sign in to BuzzFlow"
      subtitle="Enter your work email and password to access your workspace."
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link href="/register" className="font-semibold text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {resetNotice && (
          <div
            role="status"
            className="rounded-xl border border-success-border bg-success-bg px-4 py-3 text-xs font-medium text-success-fg"
          >
            Password reset successfully. Sign in with your new password.
          </div>
        )}

        {verifiedNotice && (
          <div
            role="status"
            className="rounded-xl border border-success-border bg-success-bg px-4 py-3 text-xs font-medium text-success-fg"
          >
            Email verified! You can now sign in to your workspace.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
          >
            {error}
            {error.toLowerCase().includes("verify") && isValidAuthEmail(email) && (
              <div className="mt-2">
                <Link
                  href={`/verify-email?email=${encodeURIComponent(normalizeEmail(email))}`}
                  className="font-semibold underline"
                >
                  Enter verification code →
                </Link>
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold">
            Email address
          </label>
          <div className="relative">
            <MailIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-subtle" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              disabled={submitting}
              value={email}
              placeholder="name@company.com"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              className="w-full rounded-xl border border-border bg-surface-muted/40 py-3 pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
            />
          </div>
          {fieldErrors.email && (
            <p id="login-email-error" className="mt-1.5 text-xs font-medium text-danger-fg">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <PasswordInput
          id="login-password"
          label="Password"
          value={password}
          disabled={submitting}
          placeholder="Enter your password"
          autoComplete="current-password"
          error={fieldErrors.password}
          onChange={(value) => {
            setPassword(value);
            if (fieldErrors.password) {
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }
          }}
        />

        <div className="flex items-center justify-between gap-2 pt-0.5 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-muted select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              disabled={submitting}
              onChange={(event) => setRememberMe(event.target.checked)}
              className="h-4 w-4 rounded border-border accent-accent"
            />
            <span>Remember me (30 days)</span>
          </label>

          <Link
            href="/forgot-password"
            className="font-semibold text-accent hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 flex w-full items-center justify-center rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}
