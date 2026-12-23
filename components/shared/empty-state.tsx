interface EmptyStateProps {
  message: string;
  bordered?: boolean;
}

export function EmptyState({ message, bordered = false }: EmptyStateProps) {
  if (bordered) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center">
        <p className="text-xs text-muted">{message}</p>
      </div>
    );
  }

  return <div className="px-6 py-12 text-center text-sm text-muted">{message}</div>;
}
