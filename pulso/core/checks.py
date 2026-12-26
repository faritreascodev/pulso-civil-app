"""Impide operar con casos reales sin los datos que exige la puesta en marcha."""

from typing import Any

from django.conf import settings
from django.core.checks import Error, Warning, register


@register()
def operational_readiness(app_configs: Any, **kwargs: Any) -> list[Any]:
    issues: list[Any] = []
    if settings.EMERGENCY_PHONE_VERIFIED and not settings.EMERGENCY_PHONE:
        issues.append(Error("EMERGENCY_PHONE_VERIFIED requiere EMERGENCY_PHONE.", id="pulso.E001"))
    if settings.IS_PRODUCTION and not settings.DEMO_MODE:
        required = {
            "COVERAGE_NAME": settings.COVERAGE_NAME != "Zona de demostración",
            "SERVICE_HOURS": settings.SERVICE_HOURS,
            "DATA_CONTROLLER": settings.DATA_CONTROLLER,
            "PRIVACY_CONTACT": settings.PRIVACY_CONTACT,
            "EMERGENCY_PHONE_VERIFIED": settings.EMERGENCY_PHONE_VERIFIED,
            "GUARD_EMAIL": settings.GUARD_EMAIL,
            "EMAIL_HOST": settings.EMAIL_HOST,
        }
        issues += [
            Error(f"Fuera del modo demo es obligatorio configurar {name}.", id="pulso.E002")
            for name, ok in required.items()
            if not ok
        ]
    if settings.IS_PRODUCTION and settings.DEMO_MODE:
        issues.append(Warning("Modo demo activo: nadie atiende casos reales.", id="pulso.W001"))
    return issues
