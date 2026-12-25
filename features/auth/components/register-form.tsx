"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon, MailIcon } from "@/components/shared/icons";
import { ApiError } from "@/services/api-error";
import { useAuth } from "../hooks/use-auth";
import { authService } from "../services/auth-service";
import {
  getPasswordPolicyChecks,
  getPasswordPolicyError,
  isValidAuthEmail,
  normalizeEmail,
} from "../utils/validation";
import { AuthCard } from "./auth-card";
import { PasswordInput } from "./password-input";

export function RegisterForm() {
  const router = useRouter();
  const { status } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const policyChecks = getPasswordPolicyChecks(password);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/");
    }
  }, [status, router]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const errors: Record<string, string> = {};
    const trimmedName = fullName.trim();
    const normalizedEmail = normalizeEmail(email);

    if (trimmedName.length < 2) {
      errors.full_name = "Full name must be at least 2 characters.";
    }
    if (!normalizedEmail || !isValidAuthEmail(normalizedEmail)) {
      errors.email = "Please enter a valid work email address.";
    }
    const pwError = getPasswordPolicyError(password);
    if (pwError) {
      errors.password = pwError;
    }
    if (confirmPassword !== password) {
      errors.confirm_password = "Passwords do not match.";
    }

    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await authService.register({
        full_name: trimmedName,
        email: normalizedEmail,
        password,
        confirm_password: confirmPassword,
      });
      const deliveryParam = response.email_delivery ?? "unconfigured";
      router.push(
        `/verify-email?email=${encodeURIComponent(normalizedEmail)}&delivery=${encodeURIComponent(deliveryParam)}`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        }
        setError(err.message);
      } else {
        setError("Unable to create your account right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="Start managing customers, invoices, payments, and workflows."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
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

        <div>
          <label htmlFor="register-name" className="mb-1.5 block text-sm font-semibold">
            Full name
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            disabled={submitting}
            value={fullName}
            placeholder="Alex Morgan"
            aria-invalid={Boolean(fieldErrors.full_name)}
            aria-describedby={fieldErrors.full_name ? "register-name-error" : undefined}
            onChange={(event) => {
              setFullName(event.target.value);
              if (fieldErrors.full_name) {
                setFieldErrors((prev) => ({ ...prev, full_name: "" }));
              }
            }}
            className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
          />
          {fieldErrors.full_name && (
            <p id="register-name-error" className="mt-1.5 text-xs font-medium text-danger-fg">
              {fieldErrors.full_name}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="register-email" className="mb-1.5 block text-sm font-semibold">
            Work email
          </label>
          <div className="relative">
            <MailIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-subtle" />
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              disabled={submitting}
              value={email}
              placeholder="alex@company.com"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: "" }));
                }
              }}
              className="w-full rounded-xl border border-border bg-surface-muted/40 py-3 pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
            />
          </div>
          {fieldErrors.email && (
            <p id="register-email-error" className="mt-1.5 text-xs font-medium text-danger-fg">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <PasswordInput
          id="register-password"
          label="Password"
          value={password}
          disabled={submitting}
          placeholder="Create a strong password"
          autoComplete="new-password"
          error={fieldErrors.password}
          onChange={(value) => {
            setPassword(value);
            if (fieldErrors.password) {
              setFieldErrors((prev) => ({ ...prev, password: "" }));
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
          id="register-confirm-password"
          label="Confirm password"
          value={confirmPassword}
          disabled={submitting}
          placeholder="Re-enter your password"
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
          disabled={submitting}
          className="mt-2 flex w-full items-center justify-center rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? "Creating account..." : "Create account"}
        </button>
      </form>
    </AuthCard>
  );
}
