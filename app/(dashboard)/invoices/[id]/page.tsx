import { Suspense } from "react";
import { InvoiceDetailView } from "@/features/invoices/components/invoice-detail-view";

export default function InvoiceDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1200px] animate-pulse p-5 md:p-9">
          <div className="h-8 w-48 rounded-xl bg-surface-muted" />
          <div className="mt-6 h-56 rounded-2xl border border-border bg-surface" />
        </div>
      }
    >
      <InvoiceDetailView />
    </Suspense>
  );
}
