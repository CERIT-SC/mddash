import logging
from http import HTTPStatus
from typing import TYPE_CHECKING
from uuid import uuid4

import k8s_client
from config import API_PREFIX, NAMESPACE, TARGETS
from enums import UsageOutcome
from extensions import db
from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue
from models import MdrunJob
from sanitization import (
    sanitize_bucket_name,
    sanitize_experiment_id,
    sanitize_extra_args,
    sanitize_inpcrd_name,
    sanitize_mdin_name,
    sanitize_owner,
    sanitize_owner_namespace,
    sanitize_prmtop_name,
    sanitize_tpr_name,
)
from schemas import AmberJobCreateRequestSchema, GmxJobCreateRequestSchema

if TYPE_CHECKING:
    from enums import AmberBinary, DeviceType, EwaldPreset

logger = logging.getLogger(__name__)

health_bp = Blueprint("health", __name__, url_prefix=f"{API_PREFIX}")
gmx_bp = Blueprint("gmx", __name__, url_prefix=f"{API_PREFIX}/jobs/gmx")
amber_bp = Blueprint("amber", __name__, url_prefix=f"{API_PREFIX}/jobs/amber")


# Shared handlers for job operations (not routes)
def _get_job(job_id: str) -> Response:
    """
    Get the status of a specific job.

    Returns:
        Response: A JSON response containing the job ID and current status.
    """
    job: MdrunJob = MdrunJob.query.get_or_404(job_id, description=f"Job {job_id} not found")

    status_data = {"id": job.id, "status": job.status.value}

    return jsonify(status_data)


def _delete_job(job_id: str) -> ResponseReturnValue:
    """
    Delete a job and its associated Kubernetes resources.

    Returns:
        Response: An empty JSON success response with HTTP 204.
    """
    job: MdrunJob = MdrunJob.query.get_or_404(job_id, description=f"Job {job_id} not found")

    job.record_usage(UsageOutcome.DELETED)
    job.delete()
    db.session.delete(job)
    db.session.commit()

    return "", HTTPStatus.NO_CONTENT


def _stop_job(job_id: str) -> ResponseReturnValue:
    """
    Stop a job gracefully, preserving its data and DB record.

    Returns:
        Response: An empty JSON success response with HTTP 204.
    """
    job: MdrunJob = MdrunJob.query.get_or_404(job_id, description=f"Job {job_id} not found")

    job.stop()

    return "", HTTPStatus.NO_CONTENT


# Health endpoints
@health_bp.route("", methods=["GET"])
@health_bp.route("/health", methods=["GET"])
def health_check() -> Response:
    """
    Return API health status.

    Returns:
        Response: A JSON success response indicating the API is healthy.
    """
    return jsonify("MDRun API is healthy")


# GROMACS routes
@gmx_bp.route("/<job_id>", methods=["GET"])
def get_gmx_job(job_id: str) -> Response:
    """
    Get GROMACS job status.

    Returns:
        JSON response with job ID and status.
    """
    return _get_job(job_id)


@gmx_bp.route("", methods=["POST"])
def create_gmx_job() -> ResponseReturnValue:
    """
    Create and start a new GROMACS simulation job.

    Returns:
        Response: A JSON response with the new job ID and status, with HTTP 201.
    """
    data: dict = GmxJobCreateRequestSchema().load(request.get_json(silent=True) or {})

    experiment_id = sanitize_experiment_id(data["experiment_id"])
    tpr_name = sanitize_tpr_name(data["tpr_name"])
    bucket_name = sanitize_bucket_name(data["bucket_name"])
    extra_args = sanitize_extra_args(data["extra_args"], "gmx")
    owner = sanitize_owner(data["owner"])
    owner_namespace = sanitize_owner_namespace(data["owner_namespace"])

    pme: DeviceType = data["pme"]
    nb: DeviceType = data["nb"]

    job_id = str(uuid4())
    job_name = f"mdrun-{job_id}"
    deffnm = tpr_name.removesuffix(".tpr")

    k8s_client.create_gromacs_job(
        ns=NAMESPACE,
        bucket_name=bucket_name,
        name=job_name,
        experiment_id=experiment_id,
        deffnm=deffnm,
        nb=nb.value,
        pme=pme.value,
        np=data["np"],
        ntomp=data["ntomp"],
        extra_args=extra_args,
        owner=owner,
        owner_namespace=owner_namespace,
        placement=TARGETS[data["target"]],
    )

    job = MdrunJob.create(
        job_id=job_id,
        job_name=job_name,
        experiment_id=experiment_id,
        engine="gmx",
        resources=k8s_client.gmx_resources(data["np"], data["ntomp"], nb.value, pme.value),
        owner=owner,
        owner_namespace=owner_namespace,
    )
    logger.info(
        f"Started GROMACS job {job_name} with ID {job_id} in experiment {experiment_id} on target {data['target']}"
    )

    return jsonify({"id": job.id, "status": job.last_status.value}), HTTPStatus.CREATED


@gmx_bp.route("/<job_id>", methods=["DELETE"])
def delete_gmx_job(job_id: str) -> ResponseReturnValue:
    """
    Delete a GROMACS job.

    Returns:
        Empty success response with HTTP 204.
    """
    return _delete_job(job_id)


@gmx_bp.route("/<job_id>/stop", methods=["POST"])
def stop_gmx_job(job_id: str) -> ResponseReturnValue:
    """
    Stop a GROMACS job gracefully, preserving its data.

    Returns:
        Empty success response with HTTP 204.
    """
    return _stop_job(job_id)


# AMBER routes
@amber_bp.route("/<job_id>", methods=["GET"])
def get_amber_job(job_id: str) -> Response:
    """
    Get AMBER job status.

    Returns:
        JSON response with job ID and status.
    """
    return _get_job(job_id)


@amber_bp.route("", methods=["POST"])
def create_amber_job() -> ResponseReturnValue:
    """
    Create and start a new AMBER simulation job.

    Returns:
        Response: A JSON response with the new job ID and status, with HTTP 201.
    """
    data: dict = AmberJobCreateRequestSchema().load(request.get_json(silent=True) or {})

    experiment_id = sanitize_experiment_id(data["experiment_id"])
    prmtop_name = sanitize_prmtop_name(data["prmtop_name"])
    inpcrd_name = sanitize_inpcrd_name(data["inpcrd_name"])
    mdin_name = sanitize_mdin_name(data["mdin_name"])
    bucket_name = sanitize_bucket_name(data["bucket_name"])
    extra_args = sanitize_extra_args(data["extra_args"], "amber")
    owner = sanitize_owner(data["owner"])
    owner_namespace = sanitize_owner_namespace(data["owner_namespace"])

    binary: AmberBinary = data["binary"]
    ewald: EwaldPreset = data["ewald"]

    job_id = str(uuid4())
    job_name = f"mdrun-{job_id}"

    k8s_client.create_amber_job(
        ns=NAMESPACE,
        bucket_name=bucket_name,
        name=job_name,
        experiment_id=experiment_id,
        prmtop_name=prmtop_name,
        inpcrd_name=inpcrd_name,
        mdin_name=mdin_name,
        binary=binary.value,
        np=data["np"],
        ntomp=data["ntomp"],
        ewald=ewald.value,
        extra_args=extra_args,
        owner=owner,
        owner_namespace=owner_namespace,
        placement=TARGETS[data["target"]],
    )

    job = MdrunJob.create(
        job_id=job_id,
        job_name=job_name,
        experiment_id=experiment_id,
        engine="amber",
        resources=k8s_client.amber_resources(binary.value, data["np"], data["ntomp"]),
        owner=owner,
        owner_namespace=owner_namespace,
    )
    logger.info(
        f"Started AMBER job {job_name} with ID {job_id} in experiment {experiment_id} on target {data['target']}"
    )

    return jsonify({"id": job.id, "status": job.last_status.value}), HTTPStatus.CREATED


@amber_bp.route("/<job_id>", methods=["DELETE"])
def delete_amber_job(job_id: str) -> ResponseReturnValue:
    """
    Delete an AMBER job.

    Returns:
        Empty success response with HTTP 204.
    """
    return _delete_job(job_id)


@amber_bp.route("/<job_id>/stop", methods=["POST"])
def stop_amber_job(job_id: str) -> ResponseReturnValue:
    """
    Stop an AMBER job gracefully, preserving its data.

    Returns:
        Empty success response with HTTP 204.
    """
    return _stop_job(job_id)
