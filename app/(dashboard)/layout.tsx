import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { BuzzFlowDataProvider } from "@/components/providers/buzzflow-data-provider";
import { ToastProvider } from "@/components/shared/toast-provider";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <BuzzFlowDataProvider>
      <ToastProvider>
        <AppShell>{children}</AppShell>
      </ToastProvider>
    </BuzzFlowDataProvider>
  );
}
