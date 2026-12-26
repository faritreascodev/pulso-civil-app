import logging
import time

from django.contrib.sessions.models import Session
from django.utils import timezone

from pulso.core.logs import log
from pulso.core.ratelimit import purge_old_buckets
from pulso.reports.photo_store import get_photo_store
from pulso.reports.ports import PhotoStoreError
from pulso.reports.retention import remove_orphans

from . import outbox
from .models import WorkerPulse
from .ports import Alert, AlertError, AlertSender

logger = logging.getLogger("pulso.worker")
WORKER_NAME = "alerts"
CLEANUP_SECONDS = 3600


def beat() -> None:
    WorkerPulse.objects.update_or_create(name=WORKER_NAME, defaults={"beat_at": timezone.now()})


def deliver_due(sender: AlertSender) -> int:
    """Un ciclo: reserva, envía fuera de transacción y confirma con el token."""
    events = outbox.claim_batch()
    for event in events:
        try:
            sender.send(Alert(event_id=event.id, report_id=event.report_id))
        except AlertError as error:
            outbox.reject(event, error.code)
            log(logger, "alert_rejected", logging.WARNING, code=error.code, attempt=event.attempts)
        except Exception as error:
            outbox.reject(event, type(error).__name__)
            logger.exception("alert_unexpected_error")
        else:
            confirmed = outbox.confirm(event)
            log(logger, "alert_sent", attempt=event.attempts, confirmed=confirmed)
        beat()
    return len(events)


def cleanup() -> None:
    """Limpieza que no requiere privilegios: sesiones, cuotas vencidas y objetos huérfanos."""
    Session.objects.filter(expire_date__lt=timezone.now()).delete()
    buckets = purge_old_buckets()
    try:
        orphans = remove_orphans(get_photo_store())
    except PhotoStoreError as error:
        log(logger, "cleanup_store_error", logging.WARNING, code=error.code)
        return
    log(logger, "cleanup_done", buckets=buckets, orphans=orphans)


class CleanupTimer:
    def __init__(self) -> None:
        self.next_run = time.monotonic() + 60

    def run_if_due(self) -> None:
        if time.monotonic() >= self.next_run:
            self.next_run = time.monotonic() + CLEANUP_SECONDS
            cleanup()
