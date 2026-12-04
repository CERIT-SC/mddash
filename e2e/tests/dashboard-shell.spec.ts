import { expect, test } from "@playwright/test"

// Uses the disposable MDPosit-import seed fffff: renamed, then deleted.
test("dashboard shell: search, rename, and delete an experiment", async ({ page }) => {
  await page.goto("./")

  await page.getByLabel("Search experiments").fill("villin")
  await expect(page.getByRole("link", { name: "AMBER villin headpiece folding" })).toBeVisible()
  await expect(page.getByRole("link", { name: "HIV protease inhibitor binding study" })).toHaveCount(0)

  await page.getByLabel("Search experiments").clear()
  await page.getByRole("button", { name: "Actions for MDPosit imported lysozyme trajectory" }).click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await page.getByRole("dialog").getByLabel("Name").fill("E2E renamed import")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("link", { name: "E2E renamed import" })).toBeVisible()

  await page.getByRole("button", { name: "Actions for E2E renamed import" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await page.getByRole("button", { name: "Delete experiment" }).click()
  await expect(page.getByRole("link", { name: "E2E renamed import" })).toHaveCount(0)
})

test("experiment tree: open, expand an experiment, and jump to a simulation", async ({ page }) => {
  await page.goto("./")
  await page.getByRole("button", { name: "Show experiments" }).click()
  const drawer = page.getByRole("navigation", { name: "Experiments" })

  await expect(drawer.getByRole("button", { name: /^Active/ })).toHaveAttribute("aria-expanded", "true")
  await drawer.getByRole("button", { name: "Show simulations of AMBER villin headpiece folding" }).click()
  await drawer.getByRole("link", { name: "villin_equilibration" }).click()

  // Following a link closes the sidebar and lands on that simulation's tab.
  await expect(drawer).toHaveCount(0)
  await expect(page).toHaveURL(/experiments\/ddddd\?simulation=equilibration$/)
  await expect(page.getByRole("tab", { name: "villin_equilibration", exact: true })).toHaveAttribute(
    "aria-selected",
    "true"
  )

  // Reopened, the tree starts at the current simulation.
  await page.getByRole("button", { name: "Show experiments" }).click()
  await expect(drawer.getByRole("link", { name: "villin_equilibration" })).toHaveAttribute("aria-current", "page")

  // Archived experiments have no local files, so they list without simulations.
  await drawer.getByRole("button", { name: /^Archived/ }).click()
  await expect(drawer.getByRole("link", { name: "Finished lipid raft study (archived)" })).toBeVisible()
  await expect(drawer.getByRole("button", { name: /simulations of Finished lipid raft study/ })).toHaveCount(0)

  // Widening for full names sticks across reloads.
  await drawer.getByRole("button", { name: "Widen the experiment list" }).click()
  await page.reload()
  await page.getByRole("button", { name: "Show experiments" }).click()
  await expect(drawer.getByRole("button", { name: "Narrow the experiment list" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
})
