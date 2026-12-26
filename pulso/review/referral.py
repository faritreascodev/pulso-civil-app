"""Resumen para derivar: mínimo por defecto y con aviso de posibles datos personales."""

import re
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.utils import timezone
from django.utils.formats import date_format

from pulso.reports.models import Report

from .models import ReferralChannel

SUMMARY_MAX = 1500
_PATTERNS = (
    re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),
    re.compile(r"-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}"),
    re.compile(r"\+?\d(?:[\s().-]?\d){6,14}"),
)


class InvalidReferral(Exception):
    def __init__(self, errors: dict[str, str]) -> None:
        super().__init__("invalid referral")
        self.errors = errors


@dataclass(frozen=True)
class ReferralInput:
    summary: str
    entity: str
    channel: str
    reference: str
    communicated_at: datetime | None
    confirmed: bool

    def validate(self, report: Report) -> datetime:
        """Devuelve la fecha comprobada o lanza InvalidReferral con un error por campo."""
        errors: dict[str, str] = {}
        if not 0 < len(self.summary) <= SUMMARY_MAX:
            errors["summary"] = f"Escribe el resumen comunicado, hasta {SUMMARY_MAX} caracteres."
        if not 0 < len(self.entity) <= 120:
            errors["entity"] = "Indica el organismo que recibió la comunicación."
        if self.channel not in ReferralChannel.values:
            errors["channel"] = "Elige el canal que usaste."
        if not 0 < len(self.reference) <= 120:
            errors["reference"] = "Anota la referencia: número de caso, cargo o turno que atendió."
        now = timezone.now()
        received = report.created_at.replace(second=0, microsecond=0)
        if self.communicated_at is None:
            errors["communicated_at"] = "Indica la fecha y hora de la comunicación."
        elif not received <= self.communicated_at <= now + timedelta(minutes=1):
            errors["communicated_at"] = (
                "La fecha debe estar entre la recepción del reporte y este momento."
            )
        if not self.confirmed:
            errors["confirmed"] = "Confirma que ya realizaste la comunicación."
        if errors or self.communicated_at is None:
            raise InvalidReferral(errors)
        return self.communicated_at


def possible_personal_data(text: str, alias: str = "") -> list[str]:
    """Pistas para revisión humana. No sustituye leer el texto completo."""
    found: list[str] = []
    for pattern in _PATTERNS:
        for match in pattern.findall(text):
            if not any(match in seen for seen in found):
                found.append(match.strip())
    if len(alias) >= 3 and alias.casefold() in text.casefold():
        found.append(alias)
    return found


def draft_summary(report: Report) -> str:
    """Borrador sin alias, foto ni coordenadas."""
    received = date_format(timezone.localtime(report.created_at), "j \\d\\e F \\d\\e Y, H:i")
    return "\n".join(
        [
            "Reporte ciudadano SIN VERIFICAR.",
            f"Recibido: {received}.",
            f"Prioridad asignada en revisión: {report.get_priority_display().lower()}.",
            f"Referencia del lugar: {report.place or 'no indicada'}.",
            f"Relato: {report.story}",
        ]
    )
