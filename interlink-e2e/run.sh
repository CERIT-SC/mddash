#!/usr/bin/env bash
# Run the MDRun-on-interLink tests against the environment from setup.sh; extra arguments go to pytest.
set -euo pipefail

# shellcheck source=interlink-e2e/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[[ -f "${STATE_DIR}/env" ]] || die "${STATE_DIR}/env not found: run setup.sh (or deploy.sh) first"
set -a
# shellcheck source=/dev/null
source "${STATE_DIR}/env"
set +a
mkdir -p "${LOG_DIR}"

kubectl -n "${NAMESPACE}" port-forward svc/mdrun-api "${MDRUN_LOCAL_PORT}:80" >"${LOG_DIR}/port-forward.log" 2>&1 &
port_forward=$!
trap 'kill "${port_forward}" 2>/dev/null || true' EXIT
wait_for "MDRun" 60 curl -sf "http://localhost:${MDRUN_LOCAL_PORT}/api/health"

export MDRUN_URL="http://localhost:${MDRUN_LOCAL_PORT}"
export S3_URL=http://localhost:8333
export MDRUN_NAMESPACE="${NAMESPACE}" VK_NODE PLUGIN_CONTAINER

# mdrun-api's environment has pytest and boto3; the tests only talk to MDRun, S3, kubectl and docker.
cd "${REPO_ROOT}/mdrun-api"
uv run pytest "${E2E_HERE}" "$@"
