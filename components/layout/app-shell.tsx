"use client";

import { Suspense, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { PREVIEW_WORKSPACES, type WorkspaceOption } from "./workspace-switcher";

export function AppShell({ children }: { children: ReactNode }) {
  const {
    user,
    status,
    workspaces: authWorkspaces,
    activeWorkspaceId: authWorkspaceId,
    selectWorkspace: selectAuthWorkspace,
  } = useAuth();
  const { dataMode, isLoading, loadError, refreshData } = useBuzzFlowData();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [previewWorkspaceId, setPreviewWorkspaceId] = useState(
    PREVIEW_WORKSPACES[0].id
  );

  const isAuthenticated = status === "authenticated" && authWorkspaces.length > 0;

  const workspaces: WorkspaceOption[] = useMemo(() => {
    if (!isAuthenticated) return PREVIEW_WORKSPACES;
    return authWorkspaces.map((ws) => ({
      id: ws.id,
      name: ws.name,
      plan: `${ws.plan} · ${ws.role}`,
      initial: ws.name.trim().charAt(0).toUpperCase() || "W",
    }));
  }, [isAuthenticated, authWorkspaces]);

  const selectedWorkspaceId = isAuthenticated
    ? (authWorkspaceId ?? workspaces[0].id)
    : previewWorkspaceId;

  const handleSelectWorkspace = (id: string) => {
    if (isAuthenticated) {
      selectAuthWorkspace(id);
    } else {
      setPreviewWorkspaceId(id);
    }
  };

  const activeWorkspace =
    workspaces.find((w) => w.id === selectedWorkspaceId) ?? workspaces[0];

  const currentUserLabel = user
    ? {
        name: user.full_name,
        subtitle: user.email,
        initial: user.full_name.trim().charAt(0).toUpperCase() || "U",
      }
    : {
        name: "Admin User",
        subtitle: "Workspace Owner",
        initial: "A",
      };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Suspense
        fallback={
          <aside className="fixed inset-y-0 left-0 z-20 hidden w-[245px] border-r border-border bg-surface md:block" />
        }
      >
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          desktopOpen={desktopSidebarOpen}
          activeWorkspace={activeWorkspace}
          userLabel={currentUserLabel}
        />
      </Suspense>

      <div
        className={`flex min-h-screen min-w-0 flex-col transition-[padding] duration-200 ease-in-out ${
          desktopSidebarOpen ? "md:pl-[245px]" : "md:pl-0"
        }`}
      >
        <Suspense
          fallback={
            <header className="sticky top-0 z-10 h-[72px] border-b border-border bg-surface/95" />
          }
        >
          <Topbar
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            desktopSidebarOpen={desktopSidebarOpen}
            onToggleDesktopSidebar={() => setDesktopSidebarOpen((open) => !open)}
            workspaces={workspaces}
            selectedWorkspaceId={selectedWorkspaceId}
            onSelectWorkspace={handleSelectWorkspace}
            userLabel={currentUserLabel}
          />
        </Suspense>
        <main className="min-w-0 flex-1">
          {dataMode === "api" && isLoading && (
            <div
              role="status"
              className="mx-4 mt-4 rounded-xl border border-border bg-surface-subtle px-4 py-2.5 text-xs font-medium text-muted sm:mx-6 md:mx-9"
            >
              Syncing workspace data from server...
            </div>
          )}
          {dataMode === "api" && loadError && !isLoading && (
            <div
              role="alert"
              className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-2.5 text-xs font-medium text-danger-fg sm:mx-6 md:mx-9"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void refreshData()}
                className="rounded-lg border border-danger-border bg-surface px-2.5 py-1 font-semibold text-foreground transition hover:bg-surface-muted"
              >
                Retry
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
