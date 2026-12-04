import json
from dataclasses import dataclass, field
from typing import Any

LOCAL_TARGET = "local"
_GPU_PRODUCT_LABEL = "nvidia.com/gpu.product"


@dataclass(frozen=True)
class Placement:
    """Where a simulation pod is scheduled: the cluster's own nodes or e.g. an interLink virtual kubelet."""

    name: str
    gpu_product: str = ""
    node_selector: dict[str, str] = field(default_factory=dict)
    tolerations: list[dict[str, Any]] = field(default_factory=list)
    pod_annotations: dict[str, str] = field(default_factory=dict)

    def pod_scheduling(self, *, use_gpu: bool) -> dict[str, Any]:
        """
        Build the pod spec scheduling fields for this target.

        Returns:
            The `nodeSelector`/`tolerations` entries to merge into the pod spec (empty ones omitted).
        """
        selector = dict(self.node_selector)
        if use_gpu and self.gpu_product:
            selector[_GPU_PRODUCT_LABEL] = self.gpu_product
        return {
            **({"nodeSelector": selector} if selector else {}),
            **({"tolerations": self.tolerations} if self.tolerations else {}),
        }


def load_targets(raw: str, gpu_product: str) -> dict[str, Placement]:
    """
    Parse the configured scheduling targets.

    `raw` is a JSON object mapping target names to `{nodeSelector, tolerations, podAnnotations, gpuProduct}`
    (all optional). A target without `gpuProduct` inherits the global one. The built-in `local` target
    schedules on the cluster's own nodes; a configured `local` entry replaces it.

    Returns:
        Placements keyed by target name, always including `local`.

    Raises:
        ValueError: If `raw` is not a JSON object of target objects.
    """
    configured = json.loads(raw) if raw.strip() else {}
    if not isinstance(configured, dict) or not all(isinstance(spec, dict) for spec in configured.values()):
        raise ValueError("MDRUN_TARGETS must be a JSON object mapping target names to objects")

    targets = {LOCAL_TARGET: Placement(name=LOCAL_TARGET, gpu_product=gpu_product)}
    for name, spec in configured.items():
        targets[name] = Placement(
            name=name,
            gpu_product=spec.get("gpuProduct", gpu_product),
            node_selector=spec.get("nodeSelector") or {},
            tolerations=spec.get("tolerations") or [],
            pod_annotations=spec.get("podAnnotations") or {},
        )
    return targets
