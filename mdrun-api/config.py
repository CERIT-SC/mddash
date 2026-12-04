import logging
import os
from pathlib import Path

from placement import LOCAL_TARGET, load_targets

APP_ENV = os.getenv("APP_ENV", "prod")
IS_DEV = APP_ENV == "dev"

LOG_FORMAT = "[%(asctime)s] %(levelname)s\t%(name)s: %(message)s"
LOG_LEVEL = logging.DEBUG if IS_DEV else logging.INFO
logging.basicConfig(format=LOG_FORMAT, level=LOG_LEVEL)

API_PREFIX = "/api"

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_URL = f"sqlite:///{DATA_DIR}/mdrun.db?timeout=30"

NAMESPACE = os.environ.get("POD_NAMESPACE", "default")
PVC_NAME = os.environ.get("PVC_NAME", "mdrun-api-pvc")

GPU_TYPE = os.environ.get("GPU_TYPE", "")
GPU_PRODUCT = os.environ.get("GPU_PRODUCT", "")

# Scheduling targets for simulation pods (e.g. an interLink virtual kubelet); `local` is always available.
TARGETS = load_targets(os.environ.get("MDRUN_TARGETS", ""), GPU_PRODUCT)
DEFAULT_TARGET = os.environ.get("MDRUN_DEFAULT_TARGET") or LOCAL_TARGET
if DEFAULT_TARGET not in TARGETS:
    raise ValueError(f"MDRUN_DEFAULT_TARGET {DEFAULT_TARGET!r} is not one of the configured targets {sorted(TARGETS)}")

S3_ENDPOINT = os.environ.get("S3_ENDPOINT")
S3_ACCESS_KEY = os.environ.get("S3_ACCESS_KEY")
S3_SECRET_KEY = os.environ.get("S3_SECRET_KEY")

GMX_IMAGE = os.environ.get("GMX_IMAGE", "")
AMBER_IMAGE = os.environ.get("AMBER_IMAGE", "")


def _rate(name: str) -> float | None:
    value = os.environ.get(name)
    return float(value) if value else None


# Hourly rates shared with the Tuner (`tuner.api.pricing`); usage reports leave cost blank without them.
COST_CPU_CORE_HOUR = _rate("COST_CPU_CORE_HOUR")
COST_GPU_HOUR = _rate("COST_GPU_HOUR")
COST_GB_RAM_HOUR = _rate("COST_GB_RAM_HOUR")

logger = logging.getLogger(__name__)

if not all([S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY]):
    logger.error("S3_ACCESS_KEY, S3_SECRET_KEY or S3_ENDPOINT are not set!")

if not GMX_IMAGE:
    logger.warning("GMX_IMAGE environment variable is not set. GROMACS jobs will not work.")

if not AMBER_IMAGE:
    logger.warning("AMBER_IMAGE environment variable is not set. AMBER jobs will not work.")
