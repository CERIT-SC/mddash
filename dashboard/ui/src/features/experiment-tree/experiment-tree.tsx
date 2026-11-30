import { useState, type ReactNode } from "react"

import { useListExperiments, useListSimulations } from "@/api/generated/client"
import type { Experiment } from "@/api/generated/models"
import { simulationParam } from "@/features/simulation"
import { populationReady } from "@/shared/population-state"
import {
  Badge,
  Button,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  NavItem,
  Skeleton,
} from "@e-infra/design-system"
import { Link, useParams, useSearch } from "@tanstack/react-router"
import { ChevronRight, FlaskConical, Folder, FolderOpen, LoaderCircle, Plus, Waves } from "lucide-react"

type ExperimentTreeProps = {
  /** Called after any link in the tree is followed (the mobile drawer closes on it). */
  onNavigate?: () => void
  /** Controls placed at the right end of the top row (the drawer's widen toggle). */
  actions?: ReactNode
}

/* Every row shares one height and indent step so chevrons line up across levels. */
const ROW = "min-w-0 flex-1 gap-2 px-2 py-1 text-sm no-underline"
const CHEVRON_SLOT = "size-6 shrink-0"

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

/**
 * Sidebar explorer: experiments in Active/Archived folders, each expandable to
 * its simulations. The current experiment (and its folder) start expanded; the
 * user's own toggles win from then on.
 */
export function ExperimentTree({ onNavigate, actions }: ExperimentTreeProps) {
  const query = useListExperiments({ query: { retry: false } })
  const { experimentId: currentId } = useParams({ strict: false })
  const { simulation: currentSimulation } = useSearch({ strict: false })
  const [folderOverrides, setFolderOverrides] = useState<Record<string, boolean>>({})
  const [experimentOverrides, setExperimentOverrides] = useState<Record<string, boolean>>({})

  const experiments = query.data?.status === 200 ? [...query.data.data].sort(byNewest) : undefined
  const active = experiments?.filter((experiment) => experiment.archived_at === null) ?? []
  const archived = experiments?.filter((experiment) => experiment.archived_at !== null) ?? []
  const current = experiments?.find((experiment) => experiment.id === currentId)

  const folderOpen = (key: string, containsCurrent: boolean, fallback: boolean) =>
    folderOverrides[key] ?? (containsCurrent || fallback)
  const setFolderOpen = (key: string) => (open: boolean) => setFolderOverrides((prev) => ({ ...prev, [key]: open }))

  const folders = [
    { key: "active", label: "Active", experiments: active, open: folderOpen("active", false, true) },
    {
      key: "archived",
      label: "Archived",
      experiments: archived,
      open: folderOpen("archived", current !== undefined && current.archived_at !== null, false),
    },
  ]

  let body: ReactNode
  if (query.isError) {
    body = (
      <div role="alert" className="space-y-2 px-2 py-1 text-sm">
        <p className="text-error">Experiments couldn’t be loaded.</p>
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    )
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
      <ul className="space-y-1">
        {folders.map((folder) => (
          <li key={folder.key}>
            <Collapsible open={folder.open} onOpenChange={setFolderOpen(folder.key)}>
              <CollapsibleTrigger className="hover:bg-secondary/70 flex w-full items-center gap-2 rounded-md px-1 py-1 text-sm font-semibold">
                <span className={cn(CHEVRON_SLOT, "flex items-center justify-center")}>
                  <Chevron open={folder.open} />
                </span>
                {folder.open ? <FolderOpen aria-hidden="true" size={16} /> : <Folder aria-hidden="true" size={16} />}
                <span>{folder.label}</span>
                <Badge variant="secondary">{folder.experiments.length}</Badge>
              </CollapsibleTrigger>
              <CollapsibleContent>
                {folder.experiments.length === 0 ? (
                  <p className="text-text-muted py-1 pl-9 text-sm">
                    {folder.key === "active" ? "No experiments yet." : "Nothing archived."}
                  </p>
                ) : (
                  <ul className="pl-4">
                    {folder.experiments.map((experiment) => (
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
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>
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
  const expandable = hasSimulations(experiment)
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
        <div className="flex items-center gap-1">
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
  const query = useListSimulations(experimentId, { query: { retry: false } })
  const simulations = query.data?.status === 200 ? query.data.data : undefined
  const selected = currentSimulation === undefined ? undefined : simulationParam(currentSimulation)
  const indent = "pl-12"

  if (query.isError) {
    return (
      <div role="alert" className={cn(indent, "flex items-center gap-2 py-1 text-sm")}>
        <span className="text-error">Couldn’t load simulations.</span>
        <Button size="sm" variant="link" className="h-auto p-0" onClick={() => void query.refetch()}>
          Retry
        </Button>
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
    return <p className={cn(indent, "text-text-muted py-1 text-sm")}>No simulations yet.</p>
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
