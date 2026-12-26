from typing import Any

from django.conf import settings
from django.http import HttpRequest


def site(request: HttpRequest) -> dict[str, Any]:
    phone = settings.EMERGENCY_PHONE if settings.EMERGENCY_PHONE_VERIFIED else ""
    return {
        "site": {
            "coverage": settings.COVERAGE_NAME,
            "demo": settings.DEMO_MODE,
            "service_hours": settings.SERVICE_HOURS,
            "emergency_phone": phone,
            "data_controller": settings.DATA_CONTROLLER,
            "privacy_contact": settings.PRIVACY_CONTACT,
            "report_retention_days": settings.REPORT_RETENTION_DAYS,
            "audit_retention_days": settings.AUDIT_RETENTION_DAYS,
        }
    }
