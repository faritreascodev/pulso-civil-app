import secrets

from django.conf import settings
from django.db import DatabaseError, connection
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from pulso.notifications.health import queue_health
from pulso.reports.models import Status
from pulso.review.queries import counts_by_status, oldest_unreviewed


@require_GET
def alive(request: HttpRequest) -> HttpResponse:
    return JsonResponse({"status": "ok"})


@require_GET
def ready(request: HttpRequest) -> HttpResponse:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ok"})


@require_GET
def queue(request: HttpRequest) -> HttpResponse:
    """Para un vigilante externo: solo dice si todo va bien, sin cifras."""
    healthy = queue_health().healthy
    return JsonResponse({"status": "ok" if healthy else "failing"}, status=200 if healthy else 503)


@require_GET
def metrics(request: HttpRequest) -> HttpResponse:
    expected = f"Bearer {settings.METRICS_TOKEN}".encode()
    given = request.headers.get("Authorization", "").encode()
    if not secrets.compare_digest(given, expected):
        return HttpResponse(status=404)
    health = queue_health()
    oldest = oldest_unreviewed()
    age = int((timezone.now() - oldest.created_at).total_seconds()) if oldest else 0
    counts = counts_by_status()
    pulse = -1 if health.pulse_age_s is None else health.pulse_age_s
    lines = [f'pulso_reports{{status="{s}"}} {counts.get(s, 0)}' for s in Status.values]
    lines += [
        f"pulso_oldest_unreviewed_seconds {age}",
        f"pulso_alerts_waiting {health.waiting}",
        f"pulso_alerts_oldest_wait_seconds {health.oldest_wait_s}",
        f"pulso_alerts_failed {health.failed}",
        f"pulso_worker_alive {int(health.worker_alive)}",
        f"pulso_worker_pulse_age_seconds {pulse}",
    ]
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain; version=0.0.4")
