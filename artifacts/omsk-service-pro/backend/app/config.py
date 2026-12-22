from __future__ import annotations

import os
import secrets


APP_ENV = os.environ.get("APP_ENV", "development").lower()
IS_PRODUCTION = APP_ENV == "production"
DEMO_ENABLED = os.environ.get("OSP_DEMO_ENABLED", "true" if not IS_PRODUCTION else "false").lower() == "true"
SHOW_DEMO_PASSWORD = os.environ.get("OSP_SHOW_DEMO_PASSWORD", "true" if not IS_PRODUCTION else "false").lower() == "true"
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "DemoOmsk2026!" if not IS_PRODUCTION else "")
BASE_PATH = os.environ.get("APP_BASE_PATH", "/").strip() or "/"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
STAFF_FILE_TOKEN = "staff" + "0" * 32


def session_secret() -> str:
    value = os.environ.get("SESSION_SECRET") or os.environ.get("OMSK_SESSION_SECRET")
    if value:
        return value
    if IS_PRODUCTION:
        raise RuntimeError("SESSION_SECRET must be configured in production.")
    return secrets.token_urlsafe(32)


def validate_production_config() -> None:
    if IS_PRODUCTION and not os.environ.get("DATABASE_URL"):
        raise RuntimeError("DATABASE_URL must point to PostgreSQL in production.")
    if IS_PRODUCTION and DEMO_ENABLED and not DEMO_PASSWORD:
        raise RuntimeError("Set DEMO_PASSWORD or disable OSP_DEMO_ENABLED in production.")
    storage_keys = ("S3_ENDPOINT_URL", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY")
    configured = [bool(os.environ.get(key)) for key in storage_keys]
    if any(configured) and not all(configured):
        missing = ", ".join(key for key, value in zip(storage_keys, configured) if not value)
        raise RuntimeError(f"Incomplete S3 configuration; missing: {missing}.")
