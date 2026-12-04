"""
MDRun jobs on a real interLink virtual kubelet backed by the Slurm plugin (Slurm + Apptainer in one container).

Needs the environment from interlink-e2e/setup.sh; run through interlink-e2e/run.sh, which sets the variables below.
"""

import json
import os
import subprocess
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

import boto3
import pytest
from botocore.config import Config

if TYPE_CHECKING:
    from botocore.client import BaseClient

MDRUN_URL = os.environ.get("MDRUN_URL", "http://localhost:15000")
NAMESPACE = os.environ.get("MDRUN_NAMESPACE", "mddash")
VK_NODE = os.environ.get("VK_NODE", "virtual-kubelet")
PLUGIN_CONTAINER = os.environ.get("PLUGIN_CONTAINER", "interlink-plugin")
BUCKET = os.environ.get("S3_BUCKET", "mddash-e2e")
TPR = "md.tpr"
# Image pulls, Slurm scheduling and interLink's status polling dominate; a fake run takes seconds.
TIMEOUT_SECONDS = 600
MDRUN_ENDED = {"finished", "error", "stopped"}
SLURM_ENDED = {"COMPLETED", "FAILED", "CANCELLED", "TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL", "PREEMPTED", "BOOT_FAIL"}


def _wait_for[T](what: str, probe: Callable[[], T | None], timeout: float = TIMEOUT_SECONDS) -> T:
    """Poll `probe` until it returns something other than None."""
    deadline = time.monotonic() + timeout
    while True:
        value = probe()
        if value is not None:
            return value
        if time.monotonic() > deadline:
            pytest.fail(f"timed out after {timeout:.0f}s waiting for {what}")
        time.sleep(3)


def _wait_until(what: str, condition: Callable[[], bool], timeout: float = TIMEOUT_SECONDS) -> None:
    _wait_for(what, lambda: True if condition() else None, timeout)


def _run(*command: str) -> str:
    return subprocess.run(command, check=True, capture_output=True, text=True, timeout=60).stdout.strip()


def _api(method: str, path: str = "", body: dict[str, Any] | None = None) -> tuple[int, Any]:
    request = urllib.request.Request(
        f"{MDRUN_URL}/api/jobs/gmx{path}",
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = response.read()
            return response.status, json.loads(payload) if payload else None
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()


def _submit(experiment: str, target: str, nsteps: int) -> str:
    status, body = _api(
        "POST",
        body={
            "experiment_id": experiment,
            "tpr_name": TPR,
            "bucket_name": BUCKET,
            "pme": "cpu",
            "nb": "cpu",
            "np": 1,
            "ntomp": 1,
            "extra_args": f"-nsteps {nsteps}",
            "target": target,
        },
    )
    assert status == 201, body
    return body["id"]


def _status(job_id: str) -> str:
    status, body = _api("GET", f"/{job_id}")
    assert status == 200, body
    return body["status"]


def _final_status(job_id: str) -> str:
    def probe() -> str | None:
        status = _status(job_id)
        return status if status in MDRUN_ENDED else None

    return _wait_for(f"job {job_id} to end", probe)


def _scheduled_pod(job_id: str) -> dict[str, Any]:
    """Wait for the job's pod to be bound to a node; the Job controller labels it with the Job name, mdrun-<id>."""

    def probe() -> dict[str, Any] | None:
        pods = json.loads(
            _run("kubectl", "-n", NAMESPACE, "get", "pods", "-l", f"job-name=mdrun-{job_id}", "-o", "json")
        )
        return next((pod for pod in pods["items"] if pod["spec"].get("nodeName")), None)

    return _wait_for(f"the pod of job {job_id} to be scheduled", probe, timeout=120)


def _slurm_state(job_name: str) -> str:
    """Return the state of the Slurm job named after the pod UID (the plugin's naming); ended ones stay a while."""
    return _run(
        "docker", "exec", PLUGIN_CONTAINER, "squeue", "--noheader", "--states=all", "--name", job_name, "--format=%T"
    )


def _wait_for_slurm_state(job_name: str, wanted: str) -> None:
    def reached() -> bool:
        state = _slurm_state(job_name)
        if state in SLURM_ENDED and state != wanted:
            pytest.fail(f"Slurm job {job_name} ended {state}, expected {wanted}")
        return state == wanted

    _wait_until(f"Slurm job {job_name} to be {wanted}", reached)


def _uploaded(s3: "BaseClient", experiment: str) -> set[str]:
    listing = s3.list_objects_v2(Bucket=BUCKET, Prefix=f"{experiment}/")
    return {item["Key"].removeprefix(f"{experiment}/") for item in listing.get("Contents", [])}


@pytest.fixture(scope="session")
def s3() -> "BaseClient":
    return boto3.client(
        "s3",
        endpoint_url=os.environ["S3_URL"],
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name="us-east-1",
        config=Config(s3={"addressing_style": "path"}),
    )


@pytest.fixture
def experiment(s3: "BaseClient") -> str:
    """Create an experiment holding the run input; the fake mdrun only checks that the file is there."""
    experiment = f"e2e-{uuid.uuid4().hex[:8]}"
    s3.put_object(Bucket=BUCKET, Key=f"{experiment}/{TPR}", Body=b"not a real tpr")
    return experiment


def test_job_runs_through_slurm_and_finishes(s3: "BaseClient", experiment: str) -> None:
    job_id = _submit(experiment, "hpc", nsteps=1500)

    pod = _scheduled_pod(job_id)
    assert pod["spec"]["nodeName"] == VK_NODE
    assert pod["metadata"]["annotations"]["slurm-job.vk.io/singularity-options"] == "--no-https"

    assert _final_status(job_id) == "finished"
    assert _slurm_state(pod["metadata"]["uid"]) == "COMPLETED"
    assert {"md.log", "md.gro", "md.cpt", f"mdrun-{job_id}.out"} <= _uploaded(s3, experiment)
    log = s3.get_object(Bucket=BUCKET, Key=f"{experiment}/md.log")["Body"].read().decode()
    assert "Fake GROMACS mdrun" in log
    assert "Performance:" in log


def test_job_whose_containers_never_ran_is_an_error(s3: "BaseClient", experiment: str) -> None:
    job_id = _submit(experiment, "hpc-noop", nsteps=1500)
    pod = _scheduled_pod(job_id)

    assert _final_status(job_id) == "error"
    # Slurm saw a successful job: only the missing sim log on S3 tells MDRun nothing ran.
    assert _slurm_state(pod["metadata"]["uid"]) == "COMPLETED"
    assert f"mdrun-{job_id}.out" not in _uploaded(s3, experiment)


def test_delete_cancels_the_slurm_job(experiment: str) -> None:
    job_id = _submit(experiment, "hpc", nsteps=200_000)
    slurm_job = _scheduled_pod(job_id)["metadata"]["uid"]
    _wait_for_slurm_state(slurm_job, "RUNNING")
    _wait_until(f"job {job_id} to be running", lambda: _status(job_id) == "running")

    status, body = _api("DELETE", f"/{job_id}")
    assert status == 204, body

    _wait_for_slurm_state(slurm_job, "CANCELLED")
    assert _api("GET", f"/{job_id}")[0] == 404
