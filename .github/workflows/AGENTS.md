# GitHub Actions Workflows

## Mission

CI/CD pipelines for MDDash: lint, test, type-check, build, deploy, and release.

## Workflow architecture

### `ci.yml`
Runs on PRs and via `workflow_call`. No deployment credentials. Performs formatting/lint checks, Python and TypeScript type checking, unit tests, Helm chart validation, and workflow validation (actionlint + zizmor). Called as a quality gate by both `cd.yml` and `release.yml`. Frontend work is split into parallel `frontend-static` / `frontend-test` / `frontend-build` jobs (all using the `.github/actions/setup-frontend` composite); branch protection, if used, should require each of the three checks (there is deliberately no join job).

### `cd.yml`
Triggered on `push: master`. Calls `ci.yml` as a quality gate, then calls `_deploy.yml` to deploy all images tagged `dev` to the dev environment. Concurrency group cancels superseded runs.

### `release.yml`
Triggered by `v*` tags. Validates strict SemVer (`vMAJOR.MINOR.PATCH`) and `master` ancestry. Calls `ci.yml` as a quality gate. Deploys to prod via `_deploy.yml` with `release-mode: true`. Creates a GitHub Release with generated notes on success. Serialized (non-cancelling) concurrency.

### `_deploy.yml`
Reusable deployment workflow called by `cd.yml` and `release.yml`. Owns: config setup, static image build matrices (fail-fast disabled), OCI labels via `docker/metadata-action`, per-image BuildKit registry cache, Helm chart packaging (prod only), atomic Helm deployment, health verification, and failure diagnostics.

### `codeql.yml`
CodeQL for Actions, JS/TS, Python on PRs + weekly schedule.

### `interlink-e2e.yml`
Runs `interlink-e2e/` on PRs touching `mdrun-api/`, its chart or `interlink-e2e/`, and on `workflow_dispatch`. It brings up k3s, the interLink API, a virtual kubelet and the Slurm plugin (Slurm + Apptainer) with the plugin's own `scripts/k3s-test-setup.sh` at the commit pinned in `interlink-e2e/setup.sh`, then submits MDRun jobs that run through Slurm. Not part of `ci.yml`: every run installs k3s and builds the plugin image, and it depends on external images and releases. Logs, the plugin's included, are uploaded as the `interlink-e2e-logs` artifact.

## Gotchas

- **Chart OCI namespace.** Container images use `cerit.io/mddash/<image>`; Helm charts use `cerit.io/mddash/charts/<chart>`. They must stay separate because image and chart tags otherwise overwrite each other.
- **`file://` dependency for mdrun-api.** `Chart.yaml` uses `file://../mdrun-api` so dev deploys resolve the sibling chart from local source instead of OCI. The `push-mddash-chart` Makefile target replaces it in a temporary chart copy with the chart OCI namespace for prod packaging.
- **Template injection.** Inputs/secrets are passed via `env:` blocks, not `${{ }}` interpolation in `run:` scripts.
- **Actions pinned to SHAs.** All actions use full commit SHAs with version comments. Dependabot updates monthly.
- **Dependabot covers all dependency areas** (`.github/dependabot.yml`). Ignored there are Python `>=3.14` (Ray 2.54 from the external gromacs image has no 3.14 support), jsdom `>=29` (CSSOM breaks Radix overlay tests, pinned `~26.1.0` in `dashboard/ui/package.json`), and nglview `>=4.0` (4.x sdists ship a stale 3.1.5 labextension vs their 4.0 kernel side, pinned `==3.1.4` in `notebook/requirements.txt`). Tracked manually are the pnpm version (packageManager, devcontainer pnpmVersion, `npm install -g pnpm@X` in three Dockerfiles) and gomplate/actionlint/yq in workflow `run:` steps.
- **k8s-hub lockstep.** The `quay.io/jupyterhub/k8s-hub` tag in `hub/Dockerfile` must equal the `jupyterhub` dependency version in `helm/charts/mddash/Chart.yaml`; merge the two Dependabot PRs together.
- **zizmor runs with `--min-severity high`.** Medium/warning findings don't fail CI.
- **Secrets are repo-scoped.** No GitHub Environments (repo lacks admin rights). Created in-namespace during deployment.
- **Helm v4.** `--atomic` is deprecated. Use `--rollback-on-failure` on `helm upgrade` and `--wait=legacy` on install/upgrade (the watcher wait never sees the RayCluster as current; `ray-wait` covers Ray readiness). Upgrades also carry `--force-conflicts`: the KubeRay autoscaler takes field ownership of `spec.workerGroupSpecs` on the RayCluster CR, and server-side apply would otherwise conflict and fail the deploy.
