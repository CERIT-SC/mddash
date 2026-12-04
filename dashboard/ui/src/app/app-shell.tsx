import { useEffect, useState } from "react"

import { ServerStatusBar } from "@/app/server-status-bar"
import { SiteHeader } from "@/app/site-header"
import { ExperimentTree } from "@/features/experiment-tree"
import { NotebookStatusBar } from "@/features/notebook"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import { Button, cn, Content, Sidebar, SidebarContent, Toaster } from "@e-infra/design-system"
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
  // The explorer is a jump-to sidebar over the page, below the header; it closes on navigation.
  const [explorerOpen, setExplorerOpen] = useState(false)
  // DS sidebar width by default (just past the logo); widening for full names is remembered per browser.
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
      {/* The DS sidebar keeps its own placement below the header (top, height, width, padding)
          and slide duration; fixed instead of sticky makes it float over the page rather than
          push it aside, and it slides off-canvas when closed at every width (the DS only does
          that below lg). Tailwind v4 translate-x is the `translate` property, not `transform`. */}
      <Sidebar
        id="experiment-sidebar"
        aria-hidden={!explorerOpen}
        inert={!explorerOpen}
        className={cn(
          "fixed left-0 transition-[translate,width] lg:fixed",
          explorerOpen ? "translate-x-0" : "-translate-x-full lg:-translate-x-full",
          wide && "w-[min(28rem,100vw)]"
        )}
      >
        {/* Reserve the scrollbar's width up front: on classic (non-overlay) scrollbars, expanding
            a node past the bottom would otherwise squeeze and re-truncate every row. Chromium gets a
            slim arrowless thumb (setting the standard scrollbar-width there would bring back the
            native arrows and disable these styles); Firefox, without ::-webkit-scrollbar, gets thin. */}
        <SidebarContent
          className={cn(
            "[scrollbar-gutter:stable] supports-[-moz-appearance:none]:[scrollbar-width:thin]",
            "[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent",
            "[&::-webkit-scrollbar-thumb]:bg-text-muted/40 [&::-webkit-scrollbar-thumb]:rounded-full",
            "[&::-webkit-scrollbar-thumb:hover]:bg-text-muted/70"
          )}
        >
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
        </SidebarContent>
      </Sidebar>
      {/* A light scrim under the open sidebar (the header stays live): marks the page as
          inactive and closes the sidebar on click. */}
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
