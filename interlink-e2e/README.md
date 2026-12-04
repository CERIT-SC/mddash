# MDRun on an interLink virtual kubelet (e2e)

Runs MDRun GROMACS jobs on a real interLink virtual kubelet (VK) whose Slurm plugin submits them to a
single-node Slurm with Apptainer. CI: `.github/workflows/interlink-e2e.yml`, on PRs touching `mdrun-api/`,
its chart or this directory, and on demand.

## Environment

`setup.sh` fetches `interlink-hq/interlink-slurm-plugin` at a pinned commit (`PLUGIN_COMMIT`) and runs its own
`scripts/k3s-test-setup.sh`:

- k3s on the host;
- the interLink API and the plugin as Docker containers on the `interlink-net` network. The plugin container
  runs Slurm and Apptainer, and its image is built from the pinned source;
- the VK binary as a host process, registering node `virtual-kubelet`.

`deploy.sh` then adds what MDRun needs:

| Piece | Where | Why |
|---|---|---|
| Registry `mddash-registry:5000` | Docker, `interlink-net` | Apptainer in the Slurm jobs pulls the job's images from here over HTTP: the rclone image MDRun uses (read from `_S3_SYNC_IMAGE`) and the fake GROMACS image (`fake-gmx/`) |
| SeaweedFS | Docker, host port 8333 | S3 at `http://<host IP>:8333`, reachable from MDRun in k3s and from the jobs in the plugin container (there is no interLink mesh here) |
| MDRun | k3s, namespace `mddash` | `helm/charts/mdrun-api` with `mdrun-values.yaml`, image built from this checkout |

S3 credentials are random per run (`${INTERLINK_E2E_DIR:-/tmp/mddash-interlink-e2e}/state/env`).

MDRun's targets (`mdrun-values.yaml`) both send pods to `virtual-kubelet`. Their annotations make the plugin
prefix every image with `docker://mddash-registry:5000/` and run Apptainer with `--no-https`.

## Tests

`run.sh` port-forwards MDRun to `localhost:15000` and runs `tests/` with mdrun-api's uv environment:

- **happy path**: a job on target `hpc` is scheduled on the VK and ends `COMPLETED` in Slurm. MDRun reports
  `finished`, and the fake mdrun outputs and `<job>.out` are on S3.
- **false success**: on `hpc-noop` the `pre-exec` ends the Slurm script before any container runs. Slurm and the
  plugin report success, but MDRun finds no `<job>.out` on S3 and must report `error`.
- **delete**: deleting a running job through MDRun cancels its Slurm job.

## Running it locally

`setup.sh` installs k3s with `sudo` and `cleanup.sh` uninstalls it: use a throwaway VM.

```bash
bash interlink-e2e/setup.sh
bash interlink-e2e/run.sh -k delete   # extra arguments go to pytest
bash interlink-e2e/cleanup.sh         # logs in /tmp/mddash-interlink-e2e/logs, then teardown
```

The scripts only use the cluster in `E2E_KUBECONFIG` (default `/etc/rancher/k3s/k3s.yaml`), never your
`KUBECONFIG`. `deploy.sh` also works on a kind cluster that already has the VK, the API and the plugin set up
as the plugin's script does.

## Not covered

- The interLink mesh (wstunnel/WireGuard): jobs reach S3 through the host address instead.
- GPUs and site specifics (Leonardo's proxy, SIF permissions, OpenMPI as root inside the mesh).
- Stop: it is not checkpoint-safe on interLink.
