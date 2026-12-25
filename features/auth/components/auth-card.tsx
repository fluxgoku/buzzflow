"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useTheme } from "@/components/layout/theme-provider";
import { MoonIcon, ShieldCheckIcon, SunIcon } from "@/components/shared/icons";
import { appConfig } from "@/lib/config";

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      {/* Subtle header with brand mark & theme toggle */}
      <header className="flex h-[72px] items-center justify-between px-5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-lg font-bold text-accent-foreground shadow-sm">
            B
          </div>
          <span className="text-xl font-bold tracking-tight">
            Buzz<span className="text-accent">Flow</span>
          </span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {theme === "dark" ? (
            <SunIcon className="h-[18px] w-[18px]" />
          ) : (
            <MoonIcon className="h-[18px] w-[18px]" />
          )}
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4">
        <div className="w-full max-w-[460px]">
          <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm sm:p-8">
            <div className="mb-6">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-accent-soft-border bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">
                <ShieldCheckIcon className="h-3.5 w-3.5" />
                <span>Secure workspace access</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
            </div>

            {!appConfig.apiBaseUrl && (
              <div
                role="status"
                className="mb-5 rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-xs leading-relaxed text-warning-fg"
              >
                Live authentication API is not configured yet. Set{" "}
                <code className="font-mono font-semibold">NEXT_PUBLIC_API_URL</code>{" "}
                to connect to the FastAPI backend.
              </div>
            )}

            {children}
          </div>

          {footer && (
            <div className="mt-5 text-center text-sm text-muted">{footer}</div>
          )}
        </div>
      </main>
    </div>
  );
}
