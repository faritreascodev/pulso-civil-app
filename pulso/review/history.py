"""Única puerta de escritura del historial. Debe llamarse dentro de la transacción del cambio."""

import uuid
from typing import TYPE_CHECKING

from django.utils import timezone

from .actions import Action
from .models import AuditEvent

if TYPE_CHECKING:
    from pulso.accounts.models import User

__all__ = ["Action", "record"]


def record(
    action: Action,
    *,
    report_id: uuid.UUID | None = None,
    actor: "User | None" = None,
    subject: "User | None" = None,
    from_status: str = "",
    to_status: str = "",
    reason: str = "",
) -> None:
    """``reason`` es un código estructurado. No aceptar aquí texto escrito por personas."""
    AuditEvent.objects.create(
        action=action,
        report_id=report_id,
        actor=actor,
        subject=subject,
        from_status=from_status,
        to_status=to_status,
        reason=reason,
        created_at=timezone.now(),
    )
