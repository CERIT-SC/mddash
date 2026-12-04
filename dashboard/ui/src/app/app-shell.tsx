import { useEffect, useState } from "react"

import { ServerStatusBar } from "@/app/server-status-bar"
import { SiteHeader } from "@/app/site-header"
import { ExperimentTree } from "@/features/experiment-tree"
import { NotebookStatusBar } from "@/features/notebook"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import { Button, cn, Content, ScrollArea, Sidebar, SidebarContent, Toaster } from "@e-infra/design-system"
import { Outlet, useParams, useRouteContext, type ErrorComponentProps } from "@tanstack/react-router"
import { ChevronsLeft, ChevronsRight } from "lucide-react"

const WIDE_STORAGE_KEY = "explorer-wide"

function readWide(): boolean {
  try {
    return localStorage.getItem(WIDE_STORAGE_KEY) === "true"
  } catch {
    return false
  }
}

export function AppShell() {
  const { config } = useRouteContext({ from: "__root__" })
  const { experimentId } = useParams({ strict: false })
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [wide, setWide] = useState(readWide)

  useEffect(() => {
    if (!explorerOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExplorerOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [explorerOpen])

  function toggleWide() {
    const next = !wide
    try {
      localStorage.setItem(WIDE_STORAGE_KEY, String(next))
    } catch {}
    setWide(next)
  }

  return (
    <div className="bg-background text-text min-h-screen">
      <SiteHeader
        user={config.user}
        explorerOpen={explorerOpen}
        onToggleExplorer={() => setExplorerOpen((open) => !open)}
      />
      {/* Fixed rather than the DS's sticky, so it floats over the page instead of pushing it
          aside; and off-canvas when closed at every width (the DS keeps it shown from lg). Its
          prebuilt transition-transform doesn't cover Tailwind v4's translate property. */}
      <Sidebar
        id="experiment-sidebar"
        aria-hidden={!explorerOpen}
        inert={!explorerOpen}
        className={cn(
          "fixed left-0 transition-[translate] lg:fixed",
          explorerOpen ? "translate-x-0" : "-translate-x-full lg:-translate-x-full",
          wide && "w-[min(28rem,100vw)]"
        )}
      >
        <SidebarContent>
          {/* Radix's `display: table` content wrapper grows to the longest name and defeats truncation. */}
          <ScrollArea className="h-full pr-2.5 [&_[data-slot=scroll-area-viewport]>div]:block!">
            <ExperimentTree
              onNavigate={() => setExplorerOpen(false)}
              actions={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  onClick={toggleWide}
                  aria-label={wide ? "Narrow the experiment list" : "Widen the experiment list"}
                  aria-pressed={wide}
                >
                  {wide ? <ChevronsLeft /> : <ChevronsRight />}
                </Button>
              }
            />
          </ScrollArea>
        </SidebarContent>
      </Sidebar>
      <div
        aria-hidden="true"
        className={cn(
          "fixed inset-0 top-16 z-30 bg-black/15 transition-opacity duration-300",
          explorerOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={() => setExplorerOpen(false)}
      />
      <main>
        {/* Attached to the header like the mock; kept out of Content's padding.
            Experiment pages swap in the notebook controller. Server controls don't belong there. */}
        <div className="relative z-10 flex justify-center px-4">
          {experimentId ? <NotebookStatusBar experimentId={experimentId} /> : <ServerStatusBar />}
        </div>
        <Content>
          <Outlet />
        </Content>
      </main>
      <Toaster position="top-center" richColors />
    </div>
  )
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  return <ApiErrorAlert error={error} onRetry={reset} />
}
