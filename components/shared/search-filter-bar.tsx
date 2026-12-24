"use client";

import type { ReactNode } from "react";

interface SearchFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchAriaLabel: string;
  children?: ReactNode;
}

export function SearchFilterBar({
  search,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  children,
}: SearchFilterBarProps) {
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
      <input
        type="search"
        aria-label={searchAriaLabel}
        placeholder={searchPlaceholder}
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent sm:w-[230px]"
      />
      {children}
    </div>
  );
}
