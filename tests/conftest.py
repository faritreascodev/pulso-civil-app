import io
import secrets
import time
from collections.abc import Callable, Iterator
from datetime import datetime
from typing import Any

import pytest
from django.conf import settings as django_settings
from django.test import Client
from django.utils import timezone
from django_otp import DEVICE_ID_SESSION_KEY
from django_otp.plugins.otp_totp.models import TOTPDevice
from PIL import Image

from pulso.accounts.models import User
from pulso.reports.models import Report
from pulso.reports.photo_store import S3PhotoStore, get_photo_store
from pulso.reports.ports import PhotoStoreError
from pulso.reports.submission import parse_submission
from pulso.reports.use_cases import create_report

PASSWORD = "una-frase-de-prueba-larga"
SECRET_STORY = "RELATOSECRETO humo en el edificio"


class MemoryPhotoStore:
    """Doble de PhotoStore. Pasa las mismas pruebas de contrato que S3."""

    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, datetime]] = {}
        self.broken = False

    def _guard(self) -> None:
        if self.broken:
            raise PhotoStoreError("Broken")

    def put(self, key: str, data: bytes) -> None:
        self._guard()
        self.objects[key] = (data, timezone.now())

    def get(self, key: str) -> bytes:
        self._guard()
        if key not in self.objects:
            raise PhotoStoreError("NoSuchKey")
        return self.objects[key][0]

    def delete(self, key: str) -> None:
        self._guard()
        self.objects.pop(key, None)

    def keys_older_than(self, moment: datetime) -> Iterator[str]:
        self._guard()
        yield from [k for k, (_, at) in self.objects.items() if at < moment]


@pytest.fixture
def store(monkeypatch: pytest.MonkeyPatch) -> MemoryPhotoStore:
    memory = MemoryPhotoStore()
    for module in ("pulso.web.views.public", "pulso.web.views.panel", "pulso.notifications.worker"):
        monkeypatch.setattr(f"{module}.get_photo_store", lambda: memory)
    return memory


@pytest.fixture(scope="session")
def s3_store() -> S3PhotoStore:
    get_photo_store.cache_clear()
    s3 = S3PhotoStore()
    s3.ensure_bucket()
    return s3


@pytest.fixture
def make_user(db: Any) -> Callable[..., User]:
    def build(name: str = "Alex", **roles: bool) -> User:
        email = f"{name.lower()}-{secrets.token_hex(3)}@example.test"
        user = User.objects.create_user(email, PASSWORD, full_name=name, **roles)
        TOTPDevice.objects.create(user=user, name="principal", confirmed=True)
        return user

    return build


@pytest.fixture
def operator(make_user: Any) -> User:
    return make_user("Alex", is_operator=True)


@pytest.fixture
def operator2(make_user: Any) -> User:
    return make_user("Noa", is_operator=True)


@pytest.fixture
def supervisor(make_user: Any) -> User:
    return make_user("Sam", is_operator=True, is_supervisor=True)


@pytest.fixture
def account_admin(make_user: Any) -> User:
    return make_user("Ariel", is_account_admin=True)


def signed_in(user: User, *, mfa: bool = True) -> Client:
    client = Client()
    client.force_login(user)
    session = client.session
    session["login_at"] = session["last_seen"] = int(time.time())
    if mfa:
        session[DEVICE_ID_SESSION_KEY] = user.totpdevice_set.get().persistent_id
    session.save()
    return client


def new_report(story: str = SECRET_STORY, **data: str) -> Report:
    key = secrets.token_urlsafe(32)
    return create_report(parse_submission({"story": story, **data}), key).report


def picture(fmt: str = "JPEG", size: tuple[int, int] = (64, 48), **save: Any) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, "#336699").save(out, fmt, **save)
    return out.getvalue()


@pytest.fixture(autouse=True)
def _test_environment() -> None:
    assert django_settings.ENVIRONMENT == "test"
