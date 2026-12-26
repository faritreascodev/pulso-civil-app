import logging
import secrets
import uuid
from dataclasses import dataclass

from django.db import IntegrityError, transaction
from django.utils import timezone

from pulso.core.crypto import fingerprint, random_code
from pulso.core.logs import log
from pulso.notifications import outbox
from pulso.review.history import Action, record

from .images import sanitize
from .models import Photo, Report, Status
from .ports import PhotoStore, PhotoStoreError
from .submission import Submission

logger = logging.getLogger("pulso.reports")


class IdempotencyConflict(Exception):
    """La misma clave llegó con otro contenido."""


class PhotoConflict(Exception):
    """El reporte ya tiene una foto distinta."""


@dataclass(frozen=True)
class CreateResult:
    report: Report
    created: bool


def find_by_key(submission: Submission, key: str) -> Report | None:
    """Recupera el reporte ya confirmado con esta clave, o detecta contenido distinto."""
    existing = Report.objects.filter(idempotency_hash=fingerprint("idempotency", key)).first()
    if existing is None:
        return None
    if existing.content_fingerprint != fingerprint("content", submission.canonical()):
        raise IdempotencyConflict
    return existing


def create_report(submission: Submission, key: str) -> CreateResult:
    """Guarda reporte, auditoría y aviso en una sola transacción. Seguro ante reintentos."""
    if existing := find_by_key(submission, key):
        return CreateResult(existing, created=False)
    try:
        with transaction.atomic():
            report = Report.objects.create(
                receipt_code=random_code(12),
                idempotency_hash=fingerprint("idempotency", key),
                content_fingerprint=fingerprint("content", submission.canonical()),
                story=submission.story,
                alias=submission.alias,
                place=submission.place,
                latitude=submission.latitude,
                longitude=submission.longitude,
                accuracy_m=submission.accuracy_m,
                created_at=timezone.now(),
            )
            record(Action.RECEIVED, report_id=report.id, to_status=Status.NEW)
            outbox.enqueue(report.id)
    except IntegrityError:
        # Otra solicitud con la misma clave confirmó primero: la restricción única decide.
        winner = find_by_key(submission, key)
        if winner is None:
            raise
        return CreateResult(winner, created=False)
    log(logger, "report_created", has_location=report.has_location)
    return CreateResult(report, created=True)


def attach_photo(report_id: uuid.UUID, raw: bytes, store: PhotoStore) -> Photo:
    """Sanea y guarda la única foto del reporte. Reintentar con el mismo archivo es seguro."""
    source = fingerprint("photo", raw)
    if existing := _existing_photo(report_id, source):
        return existing
    clean = sanitize(raw)
    key = f"{secrets.token_hex(24)}.jpg"
    store.put(key, clean.data)
    try:
        with transaction.atomic():
            photo = Photo.objects.create(
                report_id=report_id,
                object_key=key,
                source_fingerprint=source,
                size_bytes=len(clean.data),
                width=clean.width,
                height=clean.height,
            )
            record(Action.PHOTO_ATTACHED, report_id=report_id)
    except IntegrityError:
        _discard(store, key)
        winner = _existing_photo(report_id, source)
        if winner is None:
            raise
        return winner
    log(logger, "photo_attached", bytes=photo.size_bytes)
    return photo


def _existing_photo(report_id: uuid.UUID, source: str) -> Photo | None:
    photo = Photo.objects.filter(report_id=report_id).first()
    if photo and photo.source_fingerprint != source:
        raise PhotoConflict
    return photo


def _discard(store: PhotoStore, key: str) -> None:
    try:
        store.delete(key)
    except PhotoStoreError as error:
        # Queda huérfano y lo retira la limpieza periódica.
        log(logger, "orphan_photo", logging.WARNING, code=error.code)
