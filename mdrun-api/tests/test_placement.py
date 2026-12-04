"""Tests for parsing the configured scheduling targets (MDRUN_TARGETS)."""

import json

import pytest
from placement import LOCAL_TARGET, Placement, load_targets


def test_unset_config_yields_only_local() -> None:
    assert load_targets("", "NVIDIA-A40") == {LOCAL_TARGET: Placement(name=LOCAL_TARGET, gpu_product="NVIDIA-A40")}


def test_configured_target_is_added_next_to_local() -> None:
    raw = json.dumps({
        "hpc": {
            "nodeSelector": {"virtual-node.interlink/type": "virtual-kubelet"},
            "tolerations": [{"key": "virtual-node.interlink/no-schedule", "operator": "Exists"}],
            "podAnnotations": {"slurm-job.vk.io/flags": "--partition=gpu"},
        }
    })

    targets = load_targets(raw, "NVIDIA-A40")

    assert set(targets) == {LOCAL_TARGET, "hpc"}
    assert targets["hpc"] == Placement(
        name="hpc",
        gpu_product="NVIDIA-A40",
        node_selector={"virtual-node.interlink/type": "virtual-kubelet"},
        tolerations=[{"key": "virtual-node.interlink/no-schedule", "operator": "Exists"}],
        pod_annotations={"slurm-job.vk.io/flags": "--partition=gpu"},
    )


def test_target_can_override_or_clear_the_gpu_product() -> None:
    targets = load_targets(json.dumps({"a100": {"gpuProduct": "NVIDIA-A100"}, "any": {"gpuProduct": ""}}), "NVIDIA-A40")

    assert targets["a100"].gpu_product == "NVIDIA-A100"
    assert not targets["any"].gpu_product


@pytest.mark.parametrize("raw", ["[]", '{"hpc": "virtual-kubelet"}'])
def test_malformed_config_is_rejected(raw: str) -> None:
    with pytest.raises(ValueError, match="MDRUN_TARGETS"):
        load_targets(raw, "")
