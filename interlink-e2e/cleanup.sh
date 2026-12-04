#!/usr/bin/env bash
# Collect logs into ${LOG_DIR} (uploaded by CI), then tear everything down. Best effort: never fails.
# The plugin's cleanup also copies the Slurm job dirs and logs into its test dir and uninstalls k3s.
set -uo pipefail

# shellcheck source=interlink-e2e/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

mkdir -p "${LOG_DIR}"
log "Collecting logs into ${LOG_DIR}"
{
  kubectl get nodes -o wide
  kubectl get pods,jobs -A -o wide
  kubectl describe node "${VK_NODE}"
  kubectl -n "${NAMESPACE}" describe pods
  kubectl -n "${NAMESPACE}" get events --sort-by=.lastTimestamp
} >"${LOG_DIR}/cluster.txt" 2>&1
kubectl -n "${NAMESPACE}" logs deploy/mdrun-api --all-containers --timestamps >"${LOG_DIR}/mdrun-api.log" 2>&1
docker exec "${PLUGIN_CONTAINER}" squeue --states=all >"${LOG_DIR}/squeue.txt" 2>&1
docker logs "${S3_CONTAINER}" >"${LOG_DIR}/seaweedfs.log" 2>&1
docker logs "${REGISTRY_CONTAINER}" >"${LOG_DIR}/registry.log" 2>&1

log "Removing the registry and SeaweedFS"
# Before the plugin's cleanup, which removes their Docker network.
docker rm -f "${REGISTRY_CONTAINER}" "${S3_CONTAINER}" >/dev/null 2>&1

if [[ -f "${PLUGIN_DIR}/scripts/k3s-test-cleanup.sh" ]]; then
  bash "${PLUGIN_DIR}/scripts/k3s-test-cleanup.sh"
fi
exit 0
