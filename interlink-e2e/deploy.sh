#!/usr/bin/env bash
# Deploy MDRun next to the interLink virtual kubelet: a local registry with the images the Slurm jobs pull,
# SeaweedFS as S3 and MDRun itself. Runs after the plugin's setup (setup.sh); works on k3s and kind.
set -euo pipefail

# shellcheck source=interlink-e2e/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[[ -f "${KUBECONFIG}" ]] || die "no kubeconfig at ${KUBECONFIG} (set E2E_KUBECONFIG)"
kubectl get node "${VK_NODE}" >/dev/null || die "virtual kubelet node ${VK_NODE} not found: run setup.sh first"
mkdir -p "${STATE_DIR}" "${LOG_DIR}"

# Slurm runs the jobs inside the plugin container and MDRun runs in the cluster: the host address reaches
# both (the plugin's setup registers the virtual kubelet with the same address). No interLink mesh here.
HOST_IP=$(hostname -I | awk '{print $1}')
S3_ENDPOINT="http://${HOST_IP}:8333"
S3_BUCKET=mddash-e2e

log "Starting the local registry"
docker rm -f "${REGISTRY_CONTAINER}" >/dev/null 2>&1 || true
docker run -d --name "${REGISTRY_CONTAINER}" --network "${DOCKER_NETWORK}" -p 5000:5000 registry:2.8.3 >/dev/null
wait_for "the registry" 60 curl -sf http://localhost:5000/v2/

# Every container of an MDRun job pulls from it: the target's image-root prefixes each image with the registry.
RCLONE_IMAGE=$(sed -n 's/^_S3_SYNC_IMAGE = "\(.*\)"$/\1/p' "${REPO_ROOT}/mdrun-api/k8s_client.py")
[[ -n "${RCLONE_IMAGE}" ]] || die "_S3_SYNC_IMAGE not found in mdrun-api/k8s_client.py"
log "Pushing ${RCLONE_IMAGE} and ${FAKE_GMX_IMAGE} to the registry"
docker pull --quiet "${RCLONE_IMAGE}"
docker tag "${RCLONE_IMAGE}" "localhost:5000/${RCLONE_IMAGE}"
docker push --quiet "localhost:5000/${RCLONE_IMAGE}"
docker build -t "localhost:5000/${FAKE_GMX_IMAGE}" "${E2E_HERE}/fake-gmx"
docker push --quiet "localhost:5000/${FAKE_GMX_IMAGE}"

# The same pull the jobs make (plain HTTP, see --no-https in mdrun-values.yaml): a registry problem fails here
# rather than as a stuck job, and the Apptainer cache the jobs share is warm.
log "Pulling the job images with Apptainer in the plugin container"
docker exec "${PLUGIN_CONTAINER}" apptainer exec --no-https \
  "docker://${REGISTRY_CONTAINER}:5000/${RCLONE_IMAGE}" rclone version
docker exec "${PLUGIN_CONTAINER}" apptainer exec --no-https \
  "docker://${REGISTRY_CONTAINER}:5000/${FAKE_GMX_IMAGE}" bash -c 'command -v gmx mpirun'

log "Starting SeaweedFS"
# Throwaway credentials, kept across re-runs so a running MDRun keeps matching them.
if [[ -f "${STATE_DIR}/env" ]]; then
  # shellcheck source=/dev/null
  source "${STATE_DIR}/env"
else
  S3_ACCESS_KEY="e2e$(openssl rand -hex 8)"
  S3_SECRET_KEY="$(openssl rand -hex 24)"
  (umask 077 && printf 'S3_ACCESS_KEY=%s\nS3_SECRET_KEY=%s\nS3_BUCKET=%s\n' \
    "${S3_ACCESS_KEY}" "${S3_SECRET_KEY}" "${S3_BUCKET}" >"${STATE_DIR}/env")
fi
# World-readable: the SeaweedFS container user must read it.
cat >"${STATE_DIR}/s3.json" <<EOF
{"identities": [{"name": "mddash-e2e",
                 "credentials": [{"accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}"}],
                 "actions": ["Admin", "Read", "Write", "List", "Tagging"]}]}
EOF
chmod 644 "${STATE_DIR}/s3.json"
docker rm -f "${S3_CONTAINER}" >/dev/null 2>&1 || true
docker run -d --name "${S3_CONTAINER}" -p 8333:8333 --tmpfs /data:rw,mode=1777 \
  -v "${STATE_DIR}/s3.json:/etc/seaweedfs/s3.json:ro" --entrypoint /usr/bin/weed chrislusf/seaweedfs:4.47 \
  server -dir=/data -s3 -s3.port=8333 -s3.config=/etc/seaweedfs/s3.json \
  -master.volumeSizeLimitMB=64 -volume.max=20 >/dev/null
# Through the address the jobs use, with their rclone: proves the endpoint and the credentials.
wait_for "SeaweedFS to create bucket ${S3_BUCKET}" 120 \
  docker run --rm --network host \
  -e RCLONE_CONFIG_S3_TYPE=s3 -e RCLONE_CONFIG_S3_PROVIDER=Other -e RCLONE_CONFIG_S3_ENDPOINT="${S3_ENDPOINT}" \
  -e RCLONE_CONFIG_S3_ACCESS_KEY_ID="${S3_ACCESS_KEY}" -e RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="${S3_SECRET_KEY}" \
  "${RCLONE_IMAGE}" mkdir "s3:${S3_BUCKET}"

log "Building ${MDRUN_IMAGE}"
docker build -f "${REPO_ROOT}/mdrun-api/Dockerfile" -t "${MDRUN_IMAGE}" "${REPO_ROOT}"
context=$(kubectl config current-context)
if [[ "${context}" == kind-* ]]; then
  kind load docker-image --name "${context#kind-}" "${MDRUN_IMAGE}"
else
  docker save "${MDRUN_IMAGE}" | sudo k3s ctr images import -
fi

log "Installing MDRun"
kubectl create namespace "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "${NAMESPACE}" create secret generic s3-creds \
  --from-literal=S3_ACCESS_KEY="${S3_ACCESS_KEY}" \
  --from-literal=S3_SECRET_KEY="${S3_SECRET_KEY}" \
  --from-literal=S3_ENDPOINT="${S3_ENDPOINT}" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "${NAMESPACE}" apply -f "${E2E_HERE}/rbac.yaml"
helm upgrade --install mdrun-api "${REPO_ROOT}/helm/charts/mdrun-api" -n "${NAMESPACE}" \
  -f "${E2E_HERE}/mdrun-values.yaml" --wait --timeout 5m

log "Ready: MDRun on ${VK_NODE}, S3 at ${S3_ENDPOINT} (bucket ${S3_BUCKET})"
