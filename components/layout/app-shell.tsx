"use client";

import { Suspense, useState, type ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { PREVIEW_WORKSPACES } from "./workspace-switcher";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(
    PREVIEW_WORKSPACES[0].id
  );

  const activeWorkspace =
    PREVIEW_WORKSPACES.find((w) => w.id === selectedWorkspaceId) ??
    PREVIEW_WORKSPACES[0];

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
          activeWorkspace={activeWorkspace}
        />
      </Suspense>

      <div className="flex min-h-screen min-w-0 flex-col md:pl-[245px]">
        <Suspense
          fallback={
            <header className="sticky top-0 z-10 h-[72px] border-b border-border bg-surface/95" />
          }
        >
          <Topbar
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            workspaces={PREVIEW_WORKSPACES}
            selectedWorkspaceId={selectedWorkspaceId}
            onSelectWorkspace={setSelectedWorkspaceId}
          />
        </Suspense>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
