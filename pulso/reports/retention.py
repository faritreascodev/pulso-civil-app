"""Retención y purga. Simula por defecto; ejecutar exige el rol privilegiado de purga."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import QuerySet
from django.utils import timezone

from pulso.review.models import AuditEvent

from .models import Photo, Report, Status
from .ports import PhotoStore

ORPHAN_GRACE = timedelta(hours=1)


@dataclass(frozen=True)
class PurgeSummary:
    reports: int
    photos: int
    audit_events: int
    orphans: int


def expired_reports(now: datetime) -> QuerySet[Report]:
    cutoff = now - timedelta(days=settings.REPORT_RETENTION_DAYS)
    return Report.objects.filter(status=Status.CLOSED, closed_at__lt=cutoff)


def expired_audit(now: datetime) -> QuerySet[AuditEvent]:
    cutoff = now - timedelta(days=settings.AUDIT_RETENTION_DAYS)
    # El historial de un caso todavía conservado no se recorta.
    return AuditEvent.objects.filter(created_at__lt=cutoff).exclude(
        report_id__in=Report.objects.values("id")
    )


def orphan_keys(store: PhotoStore, now: datetime) -> list[str]:
    candidates = list(store.keys_older_than(now - ORPHAN_GRACE))
    known = set(Photo.objects.values_list("object_key", flat=True))
    return [key for key in candidates if key not in known]


def remove_orphans(store: PhotoStore) -> int:
    keys = orphan_keys(store, timezone.now())
    for key in keys:
        store.delete(key)
    return len(keys)


def purge(store: PhotoStore, *, execute: bool) -> PurgeSummary:
    now = timezone.now()
    reports = expired_reports(now)
    audit = expired_audit(now)
    summary = PurgeSummary(
        reports=reports.count(),
        photos=Photo.objects.filter(report__in=reports).count(),
        audit_events=audit.count(),
        orphans=len(orphan_keys(store, now)),
    )
    if not execute:
        return summary
    for report in reports.select_related("photo").iterator():
        # Primero el objeto: si falla, la fila sigue apuntando a él y se reintenta.
        photo = Photo.objects.filter(report=report).first()
        if photo:
            store.delete(photo.object_key)
        report.delete()
    audit.delete()
    remove_orphans(store)
    return summary
