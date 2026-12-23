import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { BuzzFlowDataProvider } from "@/components/providers/buzzflow-data-provider";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <BuzzFlowDataProvider>
      <AppShell>{children}</AppShell>
    </BuzzFlowDataProvider>
  );
}
