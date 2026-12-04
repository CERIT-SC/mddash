"""Tests for the S3 output-marker check."""

from unittest.mock import MagicMock

import outputs
import pytest
from botocore.exceptions import ClientError, EndpointConnectionError
from pytest_mock import MockerFixture


def _client_error(code: str, status: int) -> ClientError:
    return ClientError({"Error": {"Code": code}, "ResponseMetadata": {"HTTPStatusCode": status}}, "HeadObject")


@pytest.fixture
def s3(mocker: MockerFixture) -> MagicMock:
    client = MagicMock()
    mocker.patch("outputs._s3", return_value=client)
    return client


def test_existing_object(s3: MagicMock) -> None:
    """A HEAD that succeeds means the marker exists; bucket and key are split at the first slash."""
    assert outputs.marker_exists("bucket/exp/sub/mdrun-job.out") is True
    s3.head_object.assert_called_once_with(Bucket="bucket", Key="exp/sub/mdrun-job.out")


@pytest.mark.parametrize(("code", "status"), [("404", 404), ("NoSuchKey", 404), ("NotFound", 404)])
def test_missing_object(s3: MagicMock, code: str, status: int) -> None:
    """A not-found answer is definitive."""
    s3.head_object.side_effect = _client_error(code, status)

    assert outputs.marker_exists("bucket/key") is False


def test_access_denied_is_undecided(s3: MagicMock) -> None:
    """403 can hide a missing key behind missing List permission: not definitive."""
    s3.head_object.side_effect = _client_error("403", 403)

    assert outputs.marker_exists("bucket/key") is None


def test_unreachable_endpoint_is_undecided(s3: MagicMock) -> None:
    """Connection failures leave the decision to K8s."""
    s3.head_object.side_effect = EndpointConnectionError(endpoint_url="http://s3.test:9000")

    assert outputs.marker_exists("bucket/key") is None
