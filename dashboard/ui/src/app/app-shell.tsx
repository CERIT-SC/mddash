import { useState } from "react"

import { ServerStatusBar } from "@/app/server-status-bar"
import { SiteHeader } from "@/app/site-header"
import { useMediaQuery } from "@/app/use-media-query"
import { ExperimentTree } from "@/features/experiment-tree"
import { NotebookStatusBar } from "@/features/notebook"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import {
  Content,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  Toaster,
} from "@e-infra/design-system"
import { Outlet, useParams, useRouteContext, type ErrorComponentProps } from "@tanstack/react-router"

// Tailwind's `lg`: the docked sidebar (w-64) leaves the wizard enough room from here up.
const DOCKED_QUERY = "(min-width: 1024px)"
const SIDEBAR_STORAGE_KEY = "sidebar"

function readDocked(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "open"
  } catch {
    return false
  }
}

export function AppShell() {
  const { config } = useRouteContext({ from: "__root__" })
  const { experimentId } = useParams({ strict: false })
  const canDock = useMediaQuery(DOCKED_QUERY)
  // Wide screens dock the explorer beside the page and remember it; narrow ones
  // open it as a drawer that closes on navigation.
  const [docked, setDocked] = useState(readDocked)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const sidebarOpen = canDock ? docked : drawerOpen

  function toggleSidebar() {
    if (!canDock) {
      setDrawerOpen((open) => !open)
      return
    }
    const next = !docked
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "open" : "closed")
    } catch {}
    setDocked(next)
  }

  return (
    <div className="bg-background text-text min-h-screen">
      <SiteHeader user={config.user} sidebarOpen={sidebarOpen} onToggleSidebar={toggleSidebar} />
      <div className="flex">
        {canDock && docked && (
          <Sidebar id="experiment-sidebar" className="shrink-0 gap-3 p-3">
            <SidebarHeader className="text-text-muted p-1 text-sm font-medium tracking-wide uppercase">
              Experiments
            </SidebarHeader>
            <SidebarContent>
              <ExperimentTree />
            </SidebarContent>
          </Sidebar>
        )}
        <main className="min-w-0 flex-1">
          {/* Attached to the header like the mock; kept out of Content's padding.
              Experiment pages swap in the notebook controller. Server controls don't belong there. */}
          <div className="relative z-10 flex justify-center px-4">
            {experimentId ? <NotebookStatusBar experimentId={experimentId} /> : <ServerStatusBar />}
          </div>
          <Content>
            <Outlet />
          </Content>
        </main>
      </div>
      {!canDock && (
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left" className="gap-0 overflow-y-auto" aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>Experiments</SheetTitle>
            </SheetHeader>
            <div className="px-3 pb-4">
              <ExperimentTree onNavigate={() => setDrawerOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      )}
      <Toaster position="top-center" richColors />
    </div>
  )
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  return <ApiErrorAlert error={error} onRetry={reset} />
}
