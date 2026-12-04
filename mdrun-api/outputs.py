"""
Proof that a job's outputs reached S3.

A succeeded K8s job is not enough: the interLink Slurm plugin reports exit 0 for
containers that never started (e.g. the mesh setup failed before them), so the pod
ends Succeeded with nothing uploaded. The sim's stdout log ``<job>.out`` is created
by the sim container and uploaded by the s3-sync sidecar, so its presence on S3
shows the run actually happened and its sync worked.

Only a definitive "not found" overrides K8s: if S3 cannot be asked, the K8s outcome
stands (the Job is deleted right after, so there is no later chance to re-check).
"""

import logging
from functools import cache
from http import HTTPStatus

import boto3
from botocore.client import BaseClient
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from config import S3_ACCESS_KEY, S3_ENDPOINT, S3_SECRET_KEY

logger = logging.getLogger(__name__)

# Job annotation holding "<bucket>/<key>" of the object a successful run must leave on S3.
OUTPUT_MARKER_ANNOTATION = "mddash.io/output-marker"

_MISSING_CODES = {"404", "NoSuchKey", "NotFound"}


@cache
def _s3() -> BaseClient:
    return boto3.client(
        "s3",
        endpoint_url=S3_ENDPOINT,
        aws_access_key_id=S3_ACCESS_KEY,
        aws_secret_access_key=S3_SECRET_KEY,
        region_name="us-east-1",
        config=Config(
            s3={"addressing_style": "path"},
            connect_timeout=5,
            read_timeout=10,
            retries={"max_attempts": 2},
        ),
    )


def marker_exists(marker: str) -> bool | None:
    """
    Check whether the output marker object exists on S3.

    Args:
        marker: "<bucket>/<key>", as stored in the job's output-marker annotation.

    Returns:
        True if the object exists, False if S3 says it does not, None if S3 could not be asked.
    """
    bucket, _, key = marker.partition("/")
    try:
        _s3().head_object(Bucket=bucket, Key=key)
    except ClientError as e:
        error = e.response.get("Error", {})
        status = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        if str(error.get("Code")) in _MISSING_CODES or status == HTTPStatus.NOT_FOUND:
            return False
        logger.warning("Cannot check output marker s3://%s: %s", marker, error.get("Code"))
        return None
    except BotoCoreError as e:
        logger.warning("Cannot check output marker s3://%s: %s", marker, e)
        return None
    return True
