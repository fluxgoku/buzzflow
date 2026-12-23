export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-[1500px] animate-pulse p-5 md:p-9">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-2.5">
          <div className="h-8 w-56 rounded-xl bg-surface-muted" />
          <div className="h-4 w-72 rounded-lg bg-surface-muted" />
        </div>
        <div className="h-11 w-36 rounded-xl bg-surface-muted" />
      </div>

      <div className="mb-7 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-32 rounded-2xl border border-border bg-surface p-5"
          />
        ))}
      </div>

      <div className="h-80 rounded-2xl border border-border bg-surface p-6" />
    </div>
  );
}
