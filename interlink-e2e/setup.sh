#!/usr/bin/env bash
# Bring up the interLink e2e environment: k3s, the interLink API, the virtual kubelet and the Slurm plugin
# (single-node Slurm + Apptainer in one container) from the plugin's own integration-test setup, then MDRun
# and what its jobs need (deploy.sh). Installs k3s with sudo: run it in CI or a throwaway VM.
set -euo pipefail

# shellcheck source=interlink-e2e/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# interlink-hq/interlink-slurm-plugin main as of 2026-10-28. Its setup script pins the k3s version and the
# interLink release (API image and VK binary); the plugin image is built from this checkout.
PLUGIN_REPO=https://github.com/interlink-hq/interlink-slurm-plugin.git
PLUGIN_COMMIT=3bda08943084aa3f6c63107f3da3b12d3bd42dc6

log "Fetching interlink-slurm-plugin ${PLUGIN_COMMIT}"
mkdir -p "${PLUGIN_DIR}" "${PLUGIN_TEST_DIR}"
git -C "${PLUGIN_DIR}" init --quiet
git -C "${PLUGIN_DIR}" fetch --quiet --depth 1 "${PLUGIN_REPO}" "${PLUGIN_COMMIT}"
git -C "${PLUGIN_DIR}" -c advice.detachedHead=false checkout --quiet FETCH_HEAD

log "Running the plugin's k3s integration-test setup"
TEST_DIR="${PLUGIN_TEST_DIR}" bash "${PLUGIN_DIR}/scripts/k3s-test-setup.sh"

bash "${E2E_HERE}/deploy.sh"
