from collections.abc import Iterator
from contextlib import suppress
from datetime import datetime
from functools import lru_cache
from typing import TYPE_CHECKING, Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.utils.module_loading import import_string

from .ports import PhotoStore, PhotoStoreError

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client


def _error(error: Exception) -> PhotoStoreError:
    if isinstance(error, ClientError):
        return PhotoStoreError(str(error.response.get("Error", {}).get("Code", "ClientError")))
    return PhotoStoreError(type(error).__name__)


class S3PhotoStore:
    def __init__(self) -> None:
        self.bucket = settings.S3_BUCKET
        self.client: S3Client = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL or None,
            region_name=settings.S3_REGION,
            aws_access_key_id=settings.S3_ACCESS_KEY or None,
            aws_secret_access_key=settings.S3_SECRET_KEY or None,
            config=Config(
                connect_timeout=4,
                read_timeout=10,
                retries={"max_attempts": 2, "mode": "standard"},
                s3={"addressing_style": "path"} if settings.S3_ENDPOINT_URL else {},
            ),
        )

    def put(self, key: str, data: bytes) -> None:
        extra: dict[str, Any] = {}
        if settings.S3_SERVER_SIDE_ENCRYPTION != "none":
            extra["ServerSideEncryption"] = settings.S3_SERVER_SIDE_ENCRYPTION
        try:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=data, ContentType="image/jpeg", **extra
            )
        except (BotoCoreError, ClientError) as error:
            raise _error(error) from None

    def get(self, key: str) -> bytes:
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except (BotoCoreError, ClientError) as error:
            raise _error(error) from None

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except (BotoCoreError, ClientError) as error:
            raise _error(error) from None

    def keys_older_than(self, moment: datetime) -> Iterator[str]:
        try:
            for page in self.client.get_paginator("list_objects_v2").paginate(Bucket=self.bucket):
                for item in page.get("Contents", []):
                    if item["LastModified"] < moment:
                        yield item["Key"]
        except (BotoCoreError, ClientError) as error:
            raise _error(error) from None

    def ensure_bucket(self) -> None:
        """Solo para entornos locales. En producción el bucket se crea con infraestructura."""
        with suppress(
            self.client.exceptions.BucketAlreadyOwnedByYou,
            self.client.exceptions.BucketAlreadyExists,
        ):
            self.client.create_bucket(Bucket=self.bucket)


@lru_cache(maxsize=1)
def get_photo_store() -> PhotoStore:
    store: PhotoStore = import_string(settings.PHOTO_STORE)()
    return store
