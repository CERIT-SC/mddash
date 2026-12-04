# Names and paths shared by the interLink e2e scripts; sourced, not run.
# shellcheck shell=bash disable=SC2034 # the variables are used by the scripts sourcing this file

E2E_HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${E2E_HERE}/.." && pwd)"

E2E_DIR="${INTERLINK_E2E_DIR:-/tmp/mddash-interlink-e2e}"
PLUGIN_DIR="${E2E_DIR}/interlink-slurm-plugin"
# The plugin's setup keeps its configs, the VK binary and the VK/API/plugin logs here.
PLUGIN_TEST_DIR="${E2E_DIR}/interlink"
STATE_DIR="${E2E_DIR}/state"
LOG_DIR="${E2E_DIR}/logs"

# Never the caller's KUBECONFIG: these scripts deploy to and tear down whatever cluster it points at.
export KUBECONFIG="${E2E_KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"

# Fixed by the plugin's scripts/k3s-test-setup.sh.
DOCKER_NETWORK=interlink-net
PLUGIN_CONTAINER=interlink-plugin
VK_NODE=virtual-kubelet

# Ours. mdrun-values.yaml repeats the registry name (image-root) and the VK node name (nodeSelector).
REGISTRY_CONTAINER=mddash-registry
S3_CONTAINER=mddash-s3
NAMESPACE=mddash
MDRUN_IMAGE=mdrun-api:ci
FAKE_GMX_IMAGE=mddash/fake-gmx:ci
MDRUN_LOCAL_PORT=15000

log() { printf '\n=== %s\n' "$*"; }
die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

# Poll a command until it succeeds: wait_for <what> <seconds> <command...>
wait_for() {
  local what=$1 timeout=$2
  shift 2
  local deadline=$((SECONDS + timeout))
  until "$@" >/dev/null 2>&1; do
    ((SECONDS < deadline)) || die "timed out after ${timeout}s waiting for ${what}"
    sleep 2
  done
}
