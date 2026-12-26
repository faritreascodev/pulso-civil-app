"""Reglas puras del flujo de revisión. Sin base de datos ni HTTP."""

from dataclasses import dataclass
from enum import StrEnum

NEW, IN_REVIEW, REFERRED, CLOSED = "new", "in_review", "referred", "closed"
PRIORITIES = frozenset({"high", "normal", "low"})


class CloseReason(StrEnum):
    DUPLICATE = "duplicate"
    INSUFFICIENT = "insufficient"
    DISCARDED = "discarded"
    REFERRAL_DONE = "referral_done"


class ReopenReason(StrEnum):
    NEW_INFORMATION = "new_information"
    CLOSED_BY_MISTAKE = "closed_by_mistake"
    QUALITY_REVIEW = "quality_review"


CLOSE_REASONS = {
    IN_REVIEW: frozenset({CloseReason.DUPLICATE, CloseReason.INSUFFICIENT, CloseReason.DISCARDED}),
    REFERRED: frozenset({CloseReason.REFERRAL_DONE}),
}


class TransitionDenied(Exception):
    """El estado actual no admite la acción."""


class PermissionDenied(Exception):
    """Quien actúa no tiene permiso sobre este caso."""


@dataclass(frozen=True)
class Actor:
    id: object
    operator: bool
    supervisor: bool

    @property
    def handles_cases(self) -> bool:
        return self.operator or self.supervisor


@dataclass(frozen=True)
class CaseState:
    status: str
    assignee_id: object | None


def _require_owner(actor: Actor, case: CaseState) -> None:
    if not actor.handles_cases or case.assignee_id != actor.id:
        raise PermissionDenied


def _require_supervisor(actor: Actor) -> None:
    if not actor.supervisor:
        raise PermissionDenied


def take(actor: Actor, case: CaseState) -> str:
    if not actor.handles_cases:
        raise PermissionDenied
    if case.assignee_id is not None or case.status not in {NEW, IN_REVIEW}:
        raise TransitionDenied
    return IN_REVIEW


def prioritize(actor: Actor, case: CaseState, priority: str) -> str:
    _require_owner(actor, case)
    if case.status != IN_REVIEW or priority not in PRIORITIES:
        raise TransitionDenied
    return case.status


def refer(actor: Actor, case: CaseState) -> str:
    _require_owner(actor, case)
    if case.status != IN_REVIEW:
        raise TransitionDenied
    return REFERRED


def close(actor: Actor, case: CaseState, reason: str) -> str:
    _require_owner(actor, case)
    if reason not in CLOSE_REASONS.get(case.status, frozenset()):
        raise TransitionDenied
    return CLOSED


def reopen(actor: Actor, case: CaseState, reason: str) -> str:
    _require_supervisor(actor)
    if case.status != CLOSED or reason not in set(ReopenReason):
        raise TransitionDenied
    return IN_REVIEW


def reassign(actor: Actor, case: CaseState, new_assignee: Actor) -> str:
    _require_supervisor(actor)
    if case.status == CLOSED or not new_assignee.handles_cases:
        raise TransitionDenied
    if new_assignee.id == case.assignee_id:
        raise TransitionDenied
    return IN_REVIEW if case.status == NEW else case.status


def can_view_photo(actor: Actor, case: CaseState) -> bool:
    """La foto es el dato más sensible: solo responsable del caso o supervisión."""
    return actor.supervisor or (actor.operator and case.assignee_id == actor.id)
