import { useState, type ReactNode } from "react"

import { getListSimulationsQueryOptions, useListExperiments, useListSimulations } from "@/api/generated/client"
import type { Experiment } from "@/api/generated/models"
import { simulationParam } from "@/features/simulation"
import { populationReady } from "@/shared/population-state"
import { ApiErrorAlert } from "@/shared/ui/api-error-alert"
import {
  Button,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleGroup,
  CollapsibleTrigger,
  NavItem,
  Skeleton,
  Small,
} from "@e-infra/design-system"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useParams, useSearch } from "@tanstack/react-router"
import { ChevronRight, FlaskConical, LoaderCircle, Plus, Waves } from "lucide-react"

type ExperimentTreeProps = {
  onNavigate?: () => void
  actions?: ReactNode
}

const ROW = "min-w-0 flex-1 gap-2 px-2 py-1 text-sm no-underline"
const CHEVRON_SLOT = "size-6 shrink-0"
// Shared by the hover prefetch and the expanded branch, so expanding right after a hover
// (or hovering again) reuses the prefetched list instead of refetching it.
const SIMULATIONS_STALE_MS = 30_000

function Chevron({ open }: { open: boolean }) {
  return <ChevronRight aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-90")} />
}

function byNewest(a: Experiment, b: Experiment): number {
  return b.created_at.localeCompare(a.created_at)
}

/** Archived experiments have no local files and imports have no manifests yet: neither lists simulations. */
function hasSimulations(experiment: Experiment): boolean {
  return experiment.archived_at === null && populationReady(experiment)
}

/** The current experiment (and its group) start expanded; the user's own toggles win from then on. */
export function ExperimentTree({ onNavigate, actions }: ExperimentTreeProps) {
  const query = useListExperiments({ query: { retry: false } })
  const { experimentId: currentId } = useParams({ strict: false })
  const { simulation: currentSimulation } = useSearch({ strict: false })
  const [experimentOverrides, setExperimentOverrides] = useState<Record<string, boolean>>({})

  const experiments = query.data?.status === 200 ? [...query.data.data].sort(byNewest) : undefined
  const active = experiments?.filter((experiment) => experiment.archived_at === null) ?? []
  const archived = experiments?.filter((experiment) => experiment.archived_at !== null) ?? []
  const current = experiments?.find((experiment) => experiment.id === currentId)

  const groups = [
    { key: "active", label: "Active", experiments: active, defaultOpen: true },
    // Groups mount with the data, so defaultOpen already knows the current experiment.
    {
      key: "archived",
      label: "Archived",
      experiments: archived,
      defaultOpen: current !== undefined && current.archived_at !== null,
    },
  ]

  let body: ReactNode
  if (query.isError) {
    body = <ApiErrorAlert error={query.error} onRetry={() => void query.refetch()} />
  } else if (experiments === undefined) {
    body = (
      <div aria-label="Loading experiments" className="space-y-2 px-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-6 w-full" />
        ))}
      </div>
    )
  } else {
    body = (
      <div>
        {groups.map((group) => (
          <CollapsibleGroup
            key={group.key}
            title={`${group.label} (${group.experiments.length})`}
            defaultOpen={group.defaultOpen}
            className="px-0 py-1 text-sm"
          >
            {group.experiments.length === 0 ? (
              <Small className="text-text-muted pl-2">
                {group.key === "active" ? "No experiments yet." : "Nothing archived."}
              </Small>
            ) : (
              <ul>
                {group.experiments.map((experiment) => (
                  <ExperimentNode
                    key={experiment.id}
                    experiment={experiment}
                    open={experimentOverrides[experiment.id] ?? experiment.id === currentId}
                    onOpenChange={(open) => setExperimentOverrides((prev) => ({ ...prev, [experiment.id]: open }))}
                    isCurrent={experiment.id === currentId}
                    currentSimulation={currentSimulation}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            )}
          </CollapsibleGroup>
        ))}
      </div>
    )
  }

  return (
    <nav aria-label="Experiments" className="space-y-3">
      <div className="flex items-center gap-1">
        <NavItem asChild className={cn(ROW, "flex-none")}>
          <Link to="/new" onClick={onNavigate}>
            <Plus aria-hidden="true" size={16} className="shrink-0" />
            <span className="truncate">New experiment</span>
          </Link>
        </NavItem>
        <div className="ml-auto">{actions}</div>
      </div>
      {body}
    </nav>
  )
}

type ExperimentNodeProps = {
  experiment: Experiment
  open: boolean
  onOpenChange: (open: boolean) => void
  isCurrent: boolean
  currentSimulation: string | undefined
  onNavigate?: () => void
}

function ExperimentNode({
  experiment,
  open,
  onOpenChange,
  isCurrent,
  currentSimulation,
  onNavigate,
}: ExperimentNodeProps) {
  const queryClient = useQueryClient()
  const expandable = hasSimulations(experiment)
  // Listing simulations walks the experiment directory server-side (#212), so start it on
  // hover or focus; by the click it has usually landed.
  const prefetch = () => {
    if (open) return
    void queryClient.prefetchQuery({
      ...getListSimulationsQueryOptions(experiment.id, { query: { retry: false } }),
      staleTime: SIMULATIONS_STALE_MS,
    })
  }
  const link = (
    <NavItem asChild isActive={isCurrent && currentSimulation === undefined} className={ROW}>
      <Link
        to="/experiments/$experimentId"
        params={{ experimentId: experiment.id }}
        onClick={onNavigate}
        aria-current={isCurrent ? "page" : undefined}
      >
        <FlaskConical aria-hidden="true" size={16} className="shrink-0" />
        <span title={experiment.name} className={cn("truncate", isCurrent && "font-semibold")}>
          {experiment.name}
        </span>
      </Link>
    </NavItem>
  )

  if (!expandable) {
    return (
      <li className="flex items-center gap-1">
        <span className={CHEVRON_SLOT} />
        {link}
      </li>
    )
  }

  return (
    <li>
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <div className="flex items-center gap-1" onPointerEnter={prefetch} onFocus={prefetch}>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className={CHEVRON_SLOT}
              aria-label={`${open ? "Hide" : "Show"} simulations of ${experiment.name}`}
            >
              <Chevron open={open} />
            </Button>
          </CollapsibleTrigger>
          {link}
        </div>
        {/* Radix unmounts closed content, so simulations load only once a node is expanded. */}
        <CollapsibleContent>
          <SimulationBranch
            experimentId={experiment.id}
            isCurrent={isCurrent}
            currentSimulation={currentSimulation}
            onNavigate={onNavigate}
          />
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}

type SimulationBranchProps = {
  experimentId: string
  isCurrent: boolean
  currentSimulation: string | undefined
  onNavigate?: () => void
}

function SimulationBranch({ experimentId, isCurrent, currentSimulation, onNavigate }: SimulationBranchProps) {
  // Same query key as the wizard, so its polling and invalidations keep the tree fresh.
  const query = useListSimulations(experimentId, { query: { retry: false, staleTime: SIMULATIONS_STALE_MS } })
  const simulations = query.data?.status === 200 ? query.data.data : undefined
  const selected = currentSimulation === undefined ? undefined : simulationParam(currentSimulation)
  const indent = "pl-12"

  if (query.isError) {
    return (
      <div className={cn(indent, "py-1")}>
        <ApiErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }
  if (simulations === undefined) {
    return (
      <div aria-label="Loading simulations" className={cn(indent, "py-1")}>
        <Skeleton className="h-5 w-full" />
      </div>
    )
  }
  if (simulations.length === 0) {
    return <Small className={cn(indent, "text-text-muted")}>No simulations yet.</Small>
  }
  return (
    <ul className="pl-7">
      {simulations.map((simulation) => {
        const param = simulationParam(simulation.simulation_path)
        const active = isCurrent && param === selected
        return (
          <li key={simulation.simulation_path}>
            <NavItem asChild isActive={active} className={ROW}>
              <Link
                to="/experiments/$experimentId"
                params={{ experimentId }}
                search={{ simulation: param }}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
              >
                <Waves aria-hidden="true" size={16} className="shrink-0" />
                <span title={simulation.name} className="truncate">
                  {simulation.name}
                </span>
                {simulation.live && (
                  <LoaderCircle
                    aria-label="Running"
                    size={14}
                    className="text-text-muted ml-auto shrink-0 animate-spin"
                  />
                )}
              </Link>
            </NavItem>
          </li>
        )
      })}
    </ul>
  )
}
