import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AuthProvider } from "@/components/providers/auth-provider";
import { BuzzFlowDataProvider } from "@/components/providers/buzzflow-data-provider";
import { ToastProvider } from "@/components/shared/toast-provider";
import { AuthGuard } from "@/features/auth/components/auth-guard";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <BuzzFlowDataProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </BuzzFlowDataProvider>
      </AuthGuard>
    </AuthProvider>
  );
}
