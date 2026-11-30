import { useState } from "react"

import { ServerStatusBar } from "@/app/server-status-bar"
import { HeaderBrand, SiteHeader } from "@/app/site-header"
import { ExperimentTree } from "@/features/experiment-tree"
import { NotebookStatusBar } from "@/features/notebook"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import { Content, HeaderContent, HeaderLeft, Sheet, SheetContent, SheetTitle, Toaster } from "@e-infra/design-system"
import { Outlet, useParams, useRouteContext, type ErrorComponentProps } from "@tanstack/react-router"

export function AppShell() {
  const { config } = useRouteContext({ from: "__root__" })
  const { experimentId } = useParams({ strict: false })
  // The explorer is a jump-to drawer over the page; it closes on navigation.
  const [explorerOpen, setExplorerOpen] = useState(false)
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
        {/* The drawer's top row mirrors the header (same height, edge padding, gap), and
            the hamburger takes over Sheet's own close button. */}
        <SheetContent
          side="left"
          className="gap-0 overflow-y-auto [&>button:last-child]:hidden"
          aria-describedby={undefined}
        >
          <SheetTitle className="sr-only">Experiments</SheetTitle>
          <HeaderContent container={false} className="border-border h-16 shrink-0 border-b">
            <HeaderLeft>
              <HeaderBrand
                explorerOpen={explorerOpen}
                onToggleExplorer={() => setExplorerOpen(false)}
                onNavigate={() => setExplorerOpen(false)}
              />
            </HeaderLeft>
          </HeaderContent>
          <div className="px-3 py-4">
            <ExperimentTree onNavigate={() => setExplorerOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
      <Toaster position="top-center" richColors />
    </div>
  )
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  return <ApiErrorAlert error={error} onRetry={reset} />
}
