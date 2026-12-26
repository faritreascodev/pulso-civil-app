"""Casos de uso de revisión. Cada uno bloquea la fila, valida versión y deja historial."""

import uuid

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from pulso.accounts.models import User
from pulso.reports.models import Priority, Report, Status

from . import transitions as rules
from .history import Action, record
from .models import Referral
from .referral import ReferralInput


class StaleVersion(Exception):
    """Otra persona modificó el caso después de que se mostró."""


class CaseNotFound(Exception):
    pass


def actor_for(user: User) -> rules.Actor:
    return rules.Actor(
        id=user.pk,
        operator=user.is_active and user.is_operator,
        supervisor=user.is_active and user.is_supervisor,
    )


def state_of(report: Report) -> rules.CaseState:
    return rules.CaseState(status=report.status, assignee_id=report.assignee_id)


def _lock(report_id: uuid.UUID, version: int) -> Report:
    report = Report.objects.select_for_update().filter(pk=report_id).first()
    if report is None:
        raise CaseNotFound
    if report.version != version:
        raise StaleVersion
    return report


def _save(report: Report, new_status: str, action: Action, user: User, **extra: object) -> Report:
    previous, report.status = report.status, new_status
    report.version += 1
    report.save()
    record(
        action,
        report_id=report.id,
        actor=user,
        from_status=previous,
        to_status=new_status,
        **extra,  # type: ignore[arg-type]
    )
    return report


@transaction.atomic
def take(user: User, report_id: uuid.UUID, version: int) -> Report:
    report = _lock(report_id, version)
    status = rules.take(actor_for(user), state_of(report))
    report.assignee = user
    return _save(report, status, Action.TAKEN, user, subject=user)


@transaction.atomic
def prioritize(user: User, report_id: uuid.UUID, version: int, priority: str) -> Report:
    report = _lock(report_id, version)
    status = rules.prioritize(actor_for(user), state_of(report), priority)
    report.priority = Priority(priority)
    return _save(report, status, Action.PRIORITIZED, user, reason=priority)


@transaction.atomic
def refer(user: User, report_id: uuid.UUID, version: int, data: ReferralInput) -> Report:
    report = _lock(report_id, version)
    status = rules.refer(actor_for(user), state_of(report))
    communicated_at = data.validate(report)
    Referral.objects.create(
        report=report,
        entity=data.entity,
        channel=data.channel,
        reference=data.reference,
        communicated_at=communicated_at,
        summary=data.summary,
        created_by=user,
    )
    return _save(report, status, Action.REFERRED, user, reason=data.channel)


@transaction.atomic
def close(user: User, report_id: uuid.UUID, version: int, reason: str) -> Report:
    report = _lock(report_id, version)
    status = rules.close(actor_for(user), state_of(report), reason)
    report.closed_at = timezone.now()
    return _save(report, status, Action.CLOSED, user, reason=reason)


@transaction.atomic
def reopen(user: User, report_id: uuid.UUID, version: int, reason: str) -> Report:
    """Vuelve a revisión sin responsable: cualquiera del turno puede tomarlo."""
    report = _lock(report_id, version)
    status = rules.reopen(actor_for(user), state_of(report), reason)
    report.closed_at = None
    report.assignee = None
    return _save(report, status, Action.REOPENED, user, reason=reason)


@transaction.atomic
def reassign(user: User, report_id: uuid.UUID, version: int, assignee_id: uuid.UUID) -> Report:
    report = _lock(report_id, version)
    target = User.objects.filter(pk=assignee_id, is_active=True).first()
    if target is None:
        raise rules.TransitionDenied
    status = rules.reassign(actor_for(user), state_of(report), actor_for(target))
    report.assignee = target
    return _save(report, status, Action.ASSIGNED, user, subject=target)


def record_view(user: User, report: Report) -> None:
    record(Action.VIEWED, report_id=report.id, actor=user)


def authorize_photo(user: User, report: Report) -> None:
    if not rules.can_view_photo(actor_for(user), state_of(report)):
        raise rules.PermissionDenied
    record(Action.PHOTO_VIEWED, report_id=report.id, actor=user)


OPEN_STATUSES = (Status.NEW, Status.IN_REVIEW, Status.REFERRED)
CASE_HANDLERS = Q(is_operator=True) | Q(is_supervisor=True)
