"""Cola transaccional en PostgreSQL. Entrega al menos una vez."""

import uuid
from datetime import timedelta
from typing import TYPE_CHECKING

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from pulso.review.history import Action, record

from .models import DeliveryStatus, OutboxEvent

if TYPE_CHECKING:
    from pulso.accounts.models import User


def enqueue(report_id: uuid.UUID) -> None:
    now = timezone.now()
    OutboxEvent.objects.create(report_id=report_id, next_attempt_at=now, created_at=now)


@transaction.atomic
def claim_batch() -> list[OutboxEvent]:
    """Reserva avisos vencidos, también los de un worker que murió con el arrendamiento."""
    now = timezone.now()
    due = (
        OutboxEvent.objects.select_for_update(skip_locked=True)
        .filter(
            Q(status=DeliveryStatus.PENDING, next_attempt_at__lte=now)
            | Q(status=DeliveryStatus.LEASED, lease_expires_at__lte=now)
        )
        .order_by("next_attempt_at")[: settings.OUTBOX_BATCH_SIZE]
    )
    claimed = []
    for event in due:
        if event.attempts > len(settings.OUTBOX_RETRY_MINUTES):
            # Se agotó la cuota muriendo en pleno envío: no reintentar para siempre.
            event.status = DeliveryStatus.FAILED
            event.last_error = "lease_expired"
            event.lease_token = event.lease_expires_at = None
        else:
            event.status = DeliveryStatus.LEASED
            event.attempts += 1
            event.lease_token = uuid.uuid4()
            event.lease_expires_at = now + timedelta(seconds=settings.OUTBOX_LEASE_SECONDS)
            claimed.append(event)
        event.save()
    return claimed


def confirm(event: OutboxEvent) -> bool:
    """Marca enviado solo si el arrendamiento sigue siendo nuestro."""
    return bool(
        OutboxEvent.objects.filter(
            pk=event.pk, status=DeliveryStatus.LEASED, lease_token=event.lease_token
        ).update(
            status=DeliveryStatus.SENT,
            sent_at=timezone.now(),
            lease_token=None,
            lease_expires_at=None,
            last_error="",
        )
    )


def reject(event: OutboxEvent, code: str) -> bool:
    """Programa el siguiente intento o pasa a la cola de fallos."""
    delays = settings.OUTBOX_RETRY_MINUTES
    exhausted = event.attempts > len(delays)
    wait = timedelta() if exhausted else timedelta(minutes=delays[event.attempts - 1])
    return bool(
        OutboxEvent.objects.filter(
            pk=event.pk, status=DeliveryStatus.LEASED, lease_token=event.lease_token
        ).update(
            status=DeliveryStatus.FAILED if exhausted else DeliveryStatus.PENDING,
            next_attempt_at=timezone.now() + wait,
            lease_token=None,
            lease_expires_at=None,
            last_error=code,
        )
    )


@transaction.atomic
def retry_failed(actor: "User", event_id: uuid.UUID) -> bool:
    if not actor.is_supervisor:
        raise PermissionError
    event = OutboxEvent.objects.select_for_update().filter(pk=event_id).first()
    if event is None or event.status != DeliveryStatus.FAILED:
        return False
    event.status = DeliveryStatus.PENDING
    event.attempts = 0
    event.next_attempt_at = timezone.now()
    event.save(update_fields=["status", "attempts", "next_attempt_at"])
    record(Action.ALERT_RETRIED, report_id=event.report_id, actor=actor)
    return True
