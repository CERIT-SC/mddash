# Dashboard home page and navigation

The Home page (`/dash`, route `/`) is the landing view after the server starts. Its single section is **My Experiments**; a server status bar sits directly under the header.

## Global page shell

Every dashboard page shares the same chrome:

- **Header** (e-INFRA design system):
  - Left edge: a **☰ hamburger** button ("Show experiments") that opens the experiment drawer (see below).
  - Left: e-INFRA CZ logo and the **"MDDash"** label, both linking back to the Home page.
  - Left, next to the logo: navigation links **"Home"** (dashboard Home at `/`) and **"Get Token"** (`/hub/token` for JupyterHub API tokens).
  - Right: **theme toggle** (Sun/Moon icon) switching light/dark mode, the **username**, and a **"Log out"** button.
- **Status bar** attached below the header (hidden on experiment pages, where a notebook bar takes its place. See the step guides):
  - **"Server".** A green dot plus the server's live uptime (ticking every second).
  - **"Storage".** `used / limit` (e.g. `40.8 GB / 100.0 GB`) with a usage bar; shows **"Unavailable"** while usage cannot be measured. This is the only quota display in the dashboard. There are no CPU/memory cards.
  - **"Stop server"** (red outline). Opens a confirmation dialog ("Stop this server? Any unsaved notebook state will be lost…") with **"Keep running"** / **"Stop server"**. Confirming routes to `/hub/home?stop`, where the hub performs the stop and shows its stopping page.
- **Experiment drawer** (opened with ☰) slides in from the left over the page. Its top row repeats the hamburger and logo in the same spot, so the header appears to stay in place. It contains:
  - **"New experiment"** (opens the New Experiment page) and a **»/«** button that widens the drawer to show full names or narrows it back. The browser remembers the chosen width; in the narrow drawer, long names are truncated and shown in full on hover.
  - An **"Active"** folder (open by default) and an **"Archived"** folder (closed by default), each with a count. Experiments are listed newest first.
  - Each active experiment has a chevron that expands it to its **simulations**; a spinner marks a running simulation. Archived experiments and unfinished imports have no simulations to list, so they show no chevron.
  - Clicking an experiment opens its wizard; clicking a simulation opens the wizard on that simulation's tab. Following any link closes the drawer, as do ☰, Esc, or a click outside it.
  - The current experiment (and its folder, even Archived) starts expanded with the open simulation highlighted.
- Notifications appear as toasts at the top-center of the screen (e.g. `Experiment "…" created`, quota errors). Error toasts show the actionable message sent by the backend when available.
- There is no footer.

Routes: `/` (Home), `/new` (New Experiment for workflow selection; the engine filter lives in the URL as `?engine=`), and `/experiments/<id>` (experiment wizard). Unknown paths show a **"Page not found"** screen. There is no settings page and no user profile page.

## My experiments

The heading row pairs the **"My Experiments"** title with the **"New"** button that opens the New Experiment page (see "Getting Started").

Above the card grid, a toolbar offers:

- **"Search experiments"** input that filters cards by name (reflected in the URL as `?q=`).
- A sort dropdown with **"Newest first"** / **"Oldest first"** (URL `?sort=oldest`).
- **"Active"** / **"Archived"** tabs, each with a count of all experiments in it (search does not shrink the counts). The Archived tab is reflected in the URL as `?tab=archived`.

On the Active tab, cards are grouped under up to three headings: **"Populating"** (repository imports that have not finished, including failed ones), **"Notebook running"** (with a count badge; shows `N/M` when the deployment's notebook concurrency limit is known), and **"Notebook stopped"**. On the Archived tab, cards are grouped by when they were archived: **"Last 7 days"**, **"Last month"**, and **"Older"**. While loading, skeleton cards are shown. With no active experiments, the Active tab shows a **"Create your first experiment"** card linking to the New Experiment page; an empty Archived tab reads "No archived experiments.", and an empty search result reads "No experiments match …". Load failures render a durable error alert with a **"Retry"** button.

Each experiment card represents one experiment and shows:

- A **step icon tile** (flask/sliders/rocket/pulse/award) reflecting the experiment's current workflow step.
- The **name** (the whole card links to the wizard, except while the experiment is archived or being archived) and a subtitle `<workflow module or "Custom"> · <GROMACS|AMBER>`.
- A step line like **"Tune · 2 of 5"** plus a status line: "Active 12 min ago" when idle, or the live phase ("Simulating · 34%", "Tuning", "Analyzing <analysis name>") with a spinner while work is in flight. A running analysis outranks "Simulating · NN%" (mid-run analyses run alongside the simulation and are the shorter job). The percentage returns when the analysis settles.
- A **five-segment progress ladder** (one segment per workflow step; filled means completed, tinted means current).
- **Step-specific details**, e.g. Setup: "Setup ready" + "Workflow"; Tune: "Configurations — N of M explored" + "Steps"; Run: "Time remaining" + "Steps"; Analyze: "Models" + "Analyses — N of M ready"; Publish: "Published" Yes/No + "Target".
- A footer with the **source label** (e.g. "RCSB PDB (1BNA)", "Uploaded 2 files", or the notebooks repository), the **size** of the experiment data, and a **Notebook** indicator (green dot means notebook running, grey means stopped).

Card actions live in the **⋯ (ellipsis) menu** (tooltip "Actions for <name>"):

- **Rename.** Opens a "Rename experiment" dialog with a Name field and **Cancel** / **Save**.
- **Duplicate.** Shown but disabled (not yet available).
- **Start notebook** / **Stop notebook.** Controls the experiment's notebook from the Home page. Starting when the per-user notebook limit is reached opens the **"Notebook limit reached"** dialog (list the running notebooks, stop one, then use **"Start new notebook"**).
- **Archive.** Available when no jobs are running. Opens `Archive experiment "<name>"?`: the data moves to S3, the local copy is deleted once verified, and a running notebook is stopped first. Confirm with **"Archive experiment"**. The card shows **"Archiving…"** while it runs, then moves to the Archived tab labelled **"Archived <time ago>"**. An archived experiment can't be edited until restored; opening it shows a read-only notice.
- **Restore** (archived experiments only, in place of the notebook and Archive actions). Opens `Restore experiment "<name>"?`, which downloads the archived copy back to your drive and re-opens the experiment for editing. The card shows **"Restoring…"** meanwhile. A failed archive or restore shows the reason on the card.
- **Delete.** Opens `Delete experiment "<name>"?` listing exactly what is removed ("All simulation files and results (X GB)", or "The archived copy in S3" for an archived experiment; "The experiment's notebook" when present; "N running or queued job(s)" when any) and stating "This can't be undone." For an active experiment, an info block offers **"Archive instead"** to keep the results (enabled under the same conditions as Archive). Confirm with **"Delete experiment"** or **"Cancel"**. Deletion is permanent.

There is no pagination and no bulk actions.
