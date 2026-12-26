import io
import re
import secrets
from datetime import timedelta
from typing import Any

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.utils import timezone
from PIL import Image

from pulso.reports.images import InvalidImage, sanitize
from pulso.reports.models import Photo, Report
from pulso.reports.ports import PhotoStoreError
from tests.conftest import MemoryPhotoStore, new_report, picture, signed_in

JSON = {"HTTP_ACCEPT": "application/json"}


def exif_picture() -> bytes:
    image = Image.new("RGB", (80, 40), "red")
    exif = Image.Exif()
    exif[0x010F] = "MARCASECRETA"
    exif[0x0112] = 6  # Girada 90 grados.
    exif.get_ifd(0x8825).update({1: "S", 2: (0.0, 10.0, 50.0), 3: "W", 4: (78.0, 28.0, 4.0)})
    out = io.BytesIO()
    image.save(out, "JPEG", exif=exif, comment=b"COMENTARIOSECRETO")
    return out.getvalue()


def test_metadata_removed_and_orientation_applied() -> None:
    raw = exif_picture()
    assert b"MARCASECRETA" in raw
    clean = sanitize(raw)
    result = Image.open(io.BytesIO(clean.data))
    assert result.format == "JPEG"
    assert result.size == (clean.width, clean.height) == (40, 80)
    assert not result.getexif()
    assert b"Exif" not in clean.data
    assert b"SECRET" not in clean.data


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_accepted_formats_become_jpeg(fmt: str) -> None:
    assert sanitize(picture(fmt)).data[:3] == b"\xff\xd8\xff"


def test_transparent_png_and_phone_mpo() -> None:
    out = io.BytesIO()
    Image.new("RGBA", (20, 20), (0, 0, 0, 0)).save(out, "PNG")
    pixel = Image.open(io.BytesIO(sanitize(out.getvalue()).data)).getpixel((5, 5))
    assert min(pixel) > 250  # type: ignore[type-var]
    out = io.BytesIO()
    frames = [Image.new("RGB", (30, 20), c) for c in ("red", "blue")]
    frames[0].save(out, "MPO", save_all=True, append_images=frames[1:])
    assert sanitize(out.getvalue()).width == 30


def animated(fmt: str) -> bytes:
    out = io.BytesIO()
    frames = [Image.new("RGB", (20, 20), c) for c in ("red", "blue")]
    frames[0].save(out, fmt, save_all=True, append_images=frames[1:])
    return out.getvalue()


def bomb() -> bytes:
    out = io.BytesIO()
    Image.new("1", (9000, 9000)).save(out, "PNG")
    return out.getvalue()


@pytest.mark.parametrize(
    ("raw", "code"),
    [
        (b"", "empty"),
        (b"<svg onload=alert(1)>", "type"),
        (animated("GIF"), "type"),
        (animated("WEBP"), "animated"),
        (animated("PNG"), "animated"),
        (picture()[:300], "corrupt"),
        (b"\xff\xd8\xff" + b"0" * 500, "corrupt"),
        (bomb(), "pixels"),
        (b"\xff\xd8\xff" + b"0" * (8 * 1024 * 1024), "size"),
    ],
)
def test_hostile_images_rejected(raw: bytes, code: str) -> None:
    with pytest.raises(InvalidImage) as caught:
        sanitize(raw)
    assert caught.value.code == code


def upload(client: Client, grant: str, raw: bytes, **headers: str) -> Any:
    file = SimpleUploadedFile("foto.jpg", raw, "image/jpeg")
    return client.post("/reportes/foto", {"authorization": grant, "photo": file}, **headers)


@pytest.fixture
def sent(client: Client, db: Any) -> tuple[Client, str]:
    data = {"story": "Hay humo", "idempotency_key": secrets.token_urlsafe(32)}
    return client, client.post("/reportes", data, **JSON).json()["photo_authorization"]


def test_upload_and_idempotent_retry(sent: Any, store: MemoryPhotoStore) -> None:
    client, grant = sent
    raw = exif_picture()
    assert upload(client, grant, raw, **JSON).status_code == 201
    assert upload(client, grant, raw, **JSON).status_code == 201
    assert upload(client, grant, picture(size=(9, 9)), **JSON).status_code == 409
    assert Photo.objects.count() == len(store.objects) == 1
    key = Photo.objects.get().object_key
    assert re.fullmatch(r"[0-9a-f]{48}\.jpg", key)


def test_no_js_upload_from_receipt(sent: Any, store: MemoryPhotoStore) -> None:
    client, _ = sent
    page = client.get("/recibo").content.decode()
    grant = re.search(r'authorization" value="([^"]+)', page)
    assert grant
    bad = upload(client, grant[1], b"no es foto")
    assert bad.status_code == 422
    assert "Reporte recibido" in bad.content.decode()
    assert upload(client, grant[1], picture())["Location"] == "/recibo"
    assert "Foto recibida." in client.get("/recibo").content.decode()


def test_grant_bound_to_session_and_time(sent: Any, store: MemoryPhotoStore) -> None:
    client, grant = sent
    assert upload(Client(), grant, picture(), **JSON).status_code == 403
    assert upload(client, grant + "x", picture(), **JSON).status_code == 403
    Report.objects.update(created_at=timezone.now() - timedelta(minutes=16))
    assert upload(client, grant, picture(), **JSON).status_code == 403
    assert not store.objects


def test_storage_failure_keeps_text(sent: Any, store: MemoryPhotoStore) -> None:
    client, grant = sent
    store.broken = True
    response = upload(client, grant, picture(), **JSON)
    assert response.status_code == 503
    assert response["Retry-After"]
    assert Report.objects.count() == 1
    store.broken = False
    assert upload(client, grant, picture(), **JSON).status_code == 201


def test_oversized_body_cut_before_reading(sent: Any, store: MemoryPhotoStore) -> None:
    client, grant = sent
    big = b"\xff\xd8\xff" + b"0" * (8 * 1024 * 1024 + 20000)
    assert upload(client, grant, big, **JSON).status_code == 413
    form = client.post("/reportes", {"story": "a" * 70000}, **JSON)
    assert form.status_code == 413


@pytest.mark.django_db
def test_photo_access_by_case(
    operator: Any, operator2: Any, supervisor: Any, account_admin: Any, store: MemoryPhotoStore
) -> None:
    report = new_report()
    clean = sanitize(picture())
    store.put("k.jpg", clean.data)
    Photo.objects.create(
        report=report, object_key="k.jpg", source_fingerprint="x", size_bytes=1, width=1, height=1
    )
    Report.objects.filter(pk=report.pk).update(assignee=operator, status="in_review")
    url = f"/panel/{report.id}/foto"
    owner = signed_in(operator)
    served = owner.get(url)
    assert (served.status_code, served["Content-Type"]) == (200, "image/jpeg")
    assert "no-store" in served["Cache-Control"]
    assert served["X-Content-Type-Options"] == "nosniff"
    assert signed_in(supervisor).get(url).status_code == 200
    assert signed_in(operator2).get(url).status_code == 403
    assert signed_in(account_admin).get(url).status_code == 403
    assert signed_in(operator, mfa=False).get(url).status_code == 303
    assert Client().get(url).status_code == 303
    owner.post("/cuenta/salir")
    assert owner.get(url).status_code == 303
    assert report.history.filter(action="photo_viewed").count() == 2


@pytest.mark.parametrize("kind", ["memory", "s3"])
def test_store_contract(kind: str, s3_store: Any) -> None:
    """Todo adaptador cumple las mismas garantías."""
    adapter = s3_store if kind == "s3" else MemoryPhotoStore()
    key = f"{secrets.token_hex(24)}.jpg"
    adapter.put(key, b"datos")
    assert adapter.get(key) == b"datos"
    assert key in list(adapter.keys_older_than(timezone.now() + timedelta(minutes=5)))
    assert key not in list(adapter.keys_older_than(timezone.now() - timedelta(minutes=5)))
    adapter.delete(key)
    adapter.delete(key)
    with pytest.raises(PhotoStoreError) as caught:
        adapter.get(key)
    assert key not in str(caught.value)


def test_bucket_is_private(s3_store: Any) -> None:
    import httpx
    from django.conf import settings

    key = f"{secrets.token_hex(24)}.jpg"
    s3_store.put(key, b"datos")
    response = httpx.get(f"{settings.S3_ENDPOINT_URL}/{settings.S3_BUCKET}/{key}")
    s3_store.delete(key)
    assert response.status_code == 403
