import { Suspense } from "react";
import { CustomerDetailView } from "@/features/customers/components/customer-detail-view";

export default function CustomerDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1400px] animate-pulse p-5 md:p-9">
          <div className="h-8 w-48 rounded-xl bg-surface-muted" />
          <div className="mt-6 h-48 rounded-2xl border border-border bg-surface" />
        </div>
      }
    >
      <CustomerDetailView />
    </Suspense>
  );
}
