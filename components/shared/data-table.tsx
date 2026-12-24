import type { ReactNode } from "react";

interface DataTableProps {
  title: string;
  subtitle?: string;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function DataTable({
  title,
  subtitle,
  toolbar,
  footer,
  children,
}: DataTableProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex flex-col justify-between gap-4 border-b border-border p-5 lg:flex-row lg:items-center md:p-6">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          {subtitle && <p className="mt-1 text-xs text-muted">{subtitle}</p>}
        </div>
        {toolbar && <div className="w-full lg:w-auto">{toolbar}</div>}
      </div>

      <div className="overflow-x-auto">{children}</div>

      {footer && (
        <div className="border-t border-border px-5 py-4 text-xs text-muted md:px-6">
          {footer}
        </div>
      )}
    </div>
  );
}
