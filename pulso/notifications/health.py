from dataclasses import dataclass
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Min, Q
from django.utils import timezone

from .models import DeliveryStatus, OutboxEvent, WorkerPulse
from .worker import WORKER_NAME


@dataclass(frozen=True)
class QueueHealth:
    worker_alive: bool
    pulse_age_s: int | None
    waiting: int
    oldest_wait_s: int
    failed: int

    @property
    def late(self) -> bool:
        return self.oldest_wait_s > settings.QUEUE_LATE_SECONDS

    @property
    def healthy(self) -> bool:
        return self.worker_alive and not self.late and not self.failed

    @property
    def problems(self) -> list[str]:
        found = []
        if not self.worker_alive:
            found.append("El proceso de avisos no da señales de vida.")
        if self.late:
            found.append(f"El aviso más antiguo lleva {self.oldest_wait_s // 60} min sin salir.")
        if self.failed:
            found.append(f"Avisos que agotaron sus intentos: {self.failed}.")
        return found


def queue_health() -> QueueHealth:
    now = timezone.now()
    pulse = WorkerPulse.objects.filter(name=WORKER_NAME).first()
    pulse_age = int((now - pulse.beat_at).total_seconds()) if pulse else None
    waiting = Q(status__in=[DeliveryStatus.PENDING, DeliveryStatus.LEASED])
    stats = OutboxEvent.objects.aggregate(
        waiting=Count("id", filter=waiting),
        oldest=Min("created_at", filter=waiting),
        failed=Count("id", filter=Q(status=DeliveryStatus.FAILED)),
    )
    oldest = (now - stats["oldest"]) if stats["oldest"] else timedelta()
    return QueueHealth(
        worker_alive=pulse_age is not None and pulse_age <= settings.WORKER_STALE_SECONDS,
        pulse_age_s=pulse_age,
        waiting=stats["waiting"],
        oldest_wait_s=int(oldest.total_seconds()),
        failed=stats["failed"],
    )
