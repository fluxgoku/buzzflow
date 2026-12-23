import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  action?: ReactNode;
}

export function PageHeader({ title, subtitle, eyebrow, action }: PageHeaderProps) {
  return (
    <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        {eyebrow && (
          <div className="mb-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
              {eyebrow}
            </span>
          </div>
        )}
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
      </div>
      {action && <div className="self-start sm:self-auto">{action}</div>}
    </div>
  );
}
