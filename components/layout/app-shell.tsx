"use client";

import { useState, type ReactNode } from "react";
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
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeWorkspace={activeWorkspace}
      />

      <div className="flex min-h-screen min-w-0 flex-col md:pl-[245px]">
        <Topbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          workspaces={PREVIEW_WORKSPACES}
          selectedWorkspaceId={selectedWorkspaceId}
          onSelectWorkspace={setSelectedWorkspaceId}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
