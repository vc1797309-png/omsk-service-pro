from __future__ import annotations

import os
from pathlib import Path
from typing import BinaryIO

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from .config import IS_PRODUCTION


UPLOAD_ROOT = Path(os.environ.get("UPLOAD_DIR", Path(__file__).resolve().parent.parent / "uploads"))
S3_ENV_KEYS = ("S3_ENDPOINT_URL", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY")


def configured_backend() -> str:
    configured = [bool(os.environ.get(key)) for key in S3_ENV_KEYS]
    if all(configured):
        return "s3"
    if any(configured):
        missing = ", ".join(key for key, value in zip(S3_ENV_KEYS, configured) if not value)
        raise RuntimeError(f"Incomplete S3 configuration; missing: {missing}.")
    if IS_PRODUCTION:
        raise RuntimeError("S3 storage must be configured for production uploads.")
    return "local"


def _client():
    return boto3.client(
        "s3",
        endpoint_url=os.environ["S3_ENDPOINT_URL"],
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name=os.environ.get("S3_REGION", "ru-central1"),
    )


def save_upload(key: str, content: bytes, content_type: str) -> tuple[str, str]:
    backend = configured_backend()
    if backend == "s3":
        try:
            _client().put_object(
                Bucket=os.environ["S3_BUCKET"],
                Key=key,
                Body=content,
                ContentType=content_type,
            )
        except (BotoCoreError, ClientError) as error:
            raise RuntimeError("Не удалось сохранить фотографию в S3.") from error
        return "s3", key
    path = UPLOAD_ROOT / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return "local", str(path)


def read_upload(backend: str, key: str) -> tuple[bytes | BinaryIO, str | None]:
    if backend == "s3":
        try:
            result = _client().get_object(Bucket=os.environ["S3_BUCKET"], Key=key)
            return result["Body"].read(), result.get("ContentType")
        except (BotoCoreError, ClientError) as error:
            raise FileNotFoundError("Файл не найден в хранилище.") from error
    path = Path(key).resolve()
    if not path.is_relative_to(UPLOAD_ROOT.resolve()):
        raise FileNotFoundError("Недопустимый путь к файлу.")
    if not path.is_file():
        raise FileNotFoundError("Файл не найден.")
    return path.read_bytes(), None


def signed_read_url(key: str) -> str | None:
    if configured_backend() != "s3":
        return None
    try:
        return _client().generate_presigned_url(
            "get_object",
            Params={"Bucket": os.environ["S3_BUCKET"], "Key": key},
            ExpiresIn=900,
        )
    except (BotoCoreError, ClientError) as error:
        raise RuntimeError("Не удалось подготовить ссылку на фотографию.") from error
