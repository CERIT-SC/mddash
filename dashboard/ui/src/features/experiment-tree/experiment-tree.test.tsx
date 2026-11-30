import { experiment, withPopulation } from "@/shared/fixtures/experiment"
import { mockApiBySuffix } from "@/shared/fixtures/mock-fetch"
import { renderWithProviders } from "@/shared/fixtures/render-with-providers"
import { simulation } from "@/shared/fixtures/simulation"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { ExperimentTree } from "./experiment-tree"

const EXPERIMENTS = "/dash/api/experiments"

describe("ExperimentTree", () => {
  it("loads simulations only when an experiment is expanded, and links each one", async () => {
    const calls = mockApiBySuffix({
      [EXPERIMENTS]: Response.json([experiment("a1", { name: "Lysozyme" })]),
      "/experiments/a1/simulations": Response.json([
        simulation("nested/beta.simulation.json", { name: "Beta", live: true }),
      ]),
    })
    await renderWithProviders(<ExperimentTree />)

    const toggle = await screen.findByRole("button", { name: "Show simulations of Lysozyme" })
    expect(calls.some((call) => call.url.endsWith("/simulations"))).toBe(false)

    await userEvent.click(toggle)
    const link = await screen.findByRole("link", { name: /Beta/ })
    expect(link.getAttribute("href")).toBe("/experiments/a1?simulation=nested%2Fbeta")
    expect(within(link).getByLabelText("Running")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Hide simulations of Lysozyme" }))
    expect(screen.queryByRole("link", { name: /Beta/ })).toBeNull()
  })

  it("does not offer simulations for an unfinished import", async () => {
    mockApiBySuffix({
      [EXPERIMENTS]: Response.json([
        experiment("p1", { name: "Importing", population: withPopulation("p1", { status: "running" }) }),
      ]),
    })
    await renderWithProviders(<ExperimentTree />)
    await screen.findByRole("link", { name: "Importing" })
    expect(screen.queryByRole("button", { name: /simulations of Importing/ })).toBeNull()
  })

  it("keeps a durable error with a retry when the list fails", async () => {
    mockApiBySuffix({
      [EXPERIMENTS]: Response.json({ type: "urn:mddash:x", title: "Boom", detail: "no" }, { status: 500 }),
    })
    await renderWithProviders(<ExperimentTree />)
    const alert = await screen.findByRole("alert")
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument()
  })
})
