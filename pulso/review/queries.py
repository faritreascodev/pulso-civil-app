"""Consultas de lectura de la bandeja. No cambian estado."""

import base64
import binascii
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from django.db.models import Case, IntegerField, Q, QuerySet, Value, When
from django.utils import timezone

from pulso.reports.models import Priority, Report, Status

from .actions import CASE_CHANGES
from .models import AuditEvent
from .use_cases import OPEN_STATUSES

PAGE_SIZE = 25
STATUS_FILTERS = {"open": "Abiertos", **dict(Status.choices), "all": "Todos"}
PRIORITY_FILTERS = {"": "Cualquiera", **dict(Priority.choices)}
LOCATION_FILTERS = {"": "Todas", "yes": "Con ubicación", "no": "Falta ubicación"}
AGE_FILTERS = {
    "": "Cualquiera",
    "1h": "Última hora",
    "24h": "Últimas 24 horas",
    "older": "Más de 24 horas",
}


@dataclass(frozen=True)
class TrayFilters:
    status: str = "open"
    priority: str = ""
    location: str = ""
    age: str = ""
    mine: bool = False

    @classmethod
    def parse(cls, data: Mapping[str, str]) -> "TrayFilters":
        def pick(name: str, allowed: Mapping[Any, Any], default: str) -> str:
            value = data.get(name, default)
            return value if value in allowed else default

        return cls(
            status=pick("status", STATUS_FILTERS, "open"),
            priority=pick("priority", PRIORITY_FILTERS, ""),
            location=pick("location", LOCATION_FILTERS, ""),
            age=pick("age", AGE_FILTERS, ""),
            mine=data.get("mine") == "1",
        )

    @property
    def active(self) -> bool:
        return self != TrayFilters()

    def params(self) -> dict[str, str]:
        values = {
            "status": self.status if self.status != "open" else "",
            "priority": self.priority,
            "location": self.location,
            "age": self.age,
            "mine": "1" if self.mine else "",
        }
        return {k: v for k, v in values.items() if v}


@dataclass(frozen=True)
class Page:
    items: list[Report]
    next_cursor: str


def _ranked() -> QuerySet[Report]:
    """Nuevos sin evaluar, luego urgentes revisados, luego el resto."""
    return Report.objects.annotate(
        rank=Case(
            When(status=Status.NEW, then=Value(0)),
            When(priority=Priority.HIGH, status=Status.IN_REVIEW, then=Value(1)),
            When(status=Status.IN_REVIEW, then=Value(2)),
            When(status=Status.REFERRED, then=Value(3)),
            default=Value(4),
            output_field=IntegerField(),
        )
    )


def _encode(report: Any) -> str:
    raw = f"{report.rank}|{report.created_at.isoformat()}|{report.id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode(cursor: str) -> tuple[int, datetime, uuid.UUID] | None:
    try:
        rank, created, pk = base64.urlsafe_b64decode(cursor.encode()).decode().split("|")
        moment = datetime.fromisoformat(created)
        return (int(rank), moment, uuid.UUID(pk)) if moment.tzinfo else None
    except (ValueError, binascii.Error):
        return None


def tray(filters: TrayFilters, user_id: uuid.UUID, cursor: str = "") -> Page:
    now = timezone.now()
    rows = _ranked().select_related("assignee", "photo")
    if filters.status == "open":
        rows = rows.filter(status__in=OPEN_STATUSES)
    elif filters.status != "all":
        rows = rows.filter(status=filters.status)
    if filters.priority:
        rows = rows.filter(priority=filters.priority)
    located = ~Q(place="") | Q(latitude__isnull=False)
    if filters.location:
        rows = rows.filter(located if filters.location == "yes" else ~located)
    if filters.age == "older":
        rows = rows.filter(created_at__lt=now - timedelta(hours=24))
    elif filters.age:
        rows = rows.filter(created_at__gte=now - timedelta(hours=1 if filters.age == "1h" else 24))
    if filters.mine:
        rows = rows.filter(assignee_id=user_id)
    if position := _decode(cursor) if cursor else None:
        rank, moment, pk = position
        rows = rows.filter(
            Q(rank__gt=rank)
            | Q(rank=rank, created_at__lt=moment)
            | Q(rank=rank, created_at=moment, id__lt=pk)
        )
    items = list(rows.order_by("rank", "-created_at", "-id")[: PAGE_SIZE + 1])
    more = len(items) > PAGE_SIZE
    items = items[:PAGE_SIZE]
    return Page(items=items, next_cursor=_encode(items[-1]) if more else "")


@dataclass(frozen=True)
class Activity:
    """Conteos sobre una ventana fija. Contar evita perder filas confirmadas fuera de orden."""

    since: datetime
    received: int
    changed: int


def activity(since: datetime | None = None) -> Activity:
    since = since or timezone.now() - timedelta(hours=1)
    return Activity(
        since=since,
        received=Report.objects.filter(created_at__gte=since).count(),
        changed=AuditEvent.objects.filter(created_at__gte=since, action__in=CASE_CHANGES).count(),
    )


def oldest_unreviewed() -> Report | None:
    return Report.objects.filter(status=Status.NEW).order_by("created_at").first()


def counts_by_status() -> dict[str, int]:
    from django.db.models import Count

    rows = Report.objects.values_list("status").annotate(total=Count("id")).order_by()
    return dict(rows)
