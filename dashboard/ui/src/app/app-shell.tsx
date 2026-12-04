import { useState } from "react"

import { ServerStatusBar } from "@/app/server-status-bar"
import { HeaderBrand, SiteHeader } from "@/app/site-header"
import { ExperimentTree } from "@/features/experiment-tree"
import { NotebookStatusBar } from "@/features/notebook"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import {
  Button,
  cn,
  Content,
  HeaderLeft,
  Sheet,
  SheetContent,
  SheetTitle,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  Toaster,
} from "@e-infra/design-system"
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
  // The explorer is a jump-to drawer over the page; it closes on navigation.
  const [explorerOpen, setExplorerOpen] = useState(false)
  // Narrow by default (the DS sidebar width, just past the logo); widening for full names is remembered per browser.
  const [wide, setWide] = useState(readWide)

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
      <Sheet open={explorerOpen} onOpenChange={setExplorerOpen}>
        {/* Sheet supplies the overlay behaviour (dimmed page, Esc, focus trap). The sidebar's top
            row mirrors the header, and the hamburger takes over Sheet's own close button. */}
        <SheetContent
          side="left"
          className={cn(
            "gap-0 overflow-hidden transition-[width] sm:max-w-none [&>button:last-child]:hidden",
            wide ? "w-[min(28rem,100vw)]" : "w-64"
          )}
          aria-describedby={undefined}
        >
          <SheetTitle className="sr-only">Experiments</SheetTitle>
          {/* The DS sidebar, unpinned from its docked layout (sticky, below the header) to fill the drawer. */}
          <Sidebar className="static h-full w-full gap-0 border-r-0 p-0 lg:static">
            <SidebarHeader className="h-16 shrink-0 flex-row items-center gap-0 px-4 py-0">
              <HeaderLeft>
                <HeaderBrand
                  explorerOpen={explorerOpen}
                  onToggleExplorer={() => setExplorerOpen(false)}
                  onNavigate={() => setExplorerOpen(false)}
                />
              </HeaderLeft>
            </SidebarHeader>
            <SidebarContent className="px-3 py-3">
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
        </SheetContent>
      </Sheet>
      <Toaster position="top-center" richColors />
    </div>
  )
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  return <ApiErrorAlert error={error} onRetry={reset} />
}
