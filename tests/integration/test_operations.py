import io
from datetime import timedelta
from typing import Any

import pytest
from django.core.checks import run_checks
from django.core.management import CommandError, call_command
from django.db import ProgrammingError, connection, transaction
from django.test import Client
from django.utils import timezone

from pulso.reports import retention
from pulso.reports.models import Photo, Report
from pulso.review.models import AuditEvent
from tests.conftest import MemoryPhotoStore, new_report

pytestmark = pytest.mark.django_db


def denied(role: str, sql: str) -> bool:
    """Ejecuta como el rol indicado y dice si PostgreSQL lo rechaza por permisos (42501)."""
    code = None
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(f"SET LOCAL ROLE {role}")
            cursor.execute(sql)
            cursor.execute("RESET ROLE")
    except ProgrammingError as error:
        code = getattr(error.__cause__, "sqlstate", "")
        if code != "42501":
            raise
    return code is not None


def test_runtime_role_cannot_rewrite_history() -> None:
    new_report()
    call_command("apply_db_grants", stdout=io.StringIO())
    for table in ("review_auditevent", "review_referral"):
        assert denied("pulso_app", f"UPDATE {table} SET id = id")
        assert denied("pulso_app", f"DELETE FROM {table}")
        assert denied("pulso_app", f"TRUNCATE {table}")
    assert denied("pulso_app", "DELETE FROM reports_report")
    assert denied("pulso_app", "DROP TABLE review_auditevent")
    assert not denied("pulso_app", "UPDATE reports_report SET version = version")
    assert not denied("pulso_app", "SELECT count(*) FROM review_auditevent")
    assert denied("pulso_purge", "SELECT * FROM accounts_user")
    assert denied("pulso_purge", "UPDATE reports_report SET version = 1")
    assert not denied("pulso_purge", "DELETE FROM review_auditevent")


def old_case(store: MemoryPhotoStore, days: int, status: str = "closed") -> Report:
    report = new_report()
    moment = timezone.now() - timedelta(days=days)
    Report.objects.filter(pk=report.pk).update(status=status, closed_at=moment)
    store.put(f"{report.pk}.jpg", b"x")
    Photo.objects.create(
        report=report,
        object_key=f"{report.pk}.jpg",
        source_fingerprint="x",
        size_bytes=1,
        width=1,
        height=1,
    )
    return report


def test_purge_simulates_first_then_deletes(store: MemoryPhotoStore, settings: Any) -> None:
    settings.REPORT_RETENTION_DAYS = 180
    expired, recent = old_case(store, 181), old_case(store, 10)
    store.objects["huerfano.jpg"] = (b"x", timezone.now() - timedelta(hours=2))
    store.objects["subiendo.jpg"] = (b"x", timezone.now())

    summary = retention.purge(store, execute=False)
    assert (summary.reports, summary.photos, summary.orphans) == (1, 1, 1)
    assert Report.objects.count() == 2
    assert len(store.objects) == 4

    retention.purge(store, execute=True)
    assert list(Report.objects.all()) == [recent]
    assert set(store.objects) == {f"{recent.pk}.jpg", "subiendo.jpg"}
    # La huella de lo hecho sobrevive al caso hasta su propio plazo.
    assert AuditEvent.objects.filter(report_id=expired.pk).exists()
    settings.AUDIT_RETENTION_DAYS = 0
    retention.purge(store, execute=True)
    assert not AuditEvent.objects.filter(report_id=expired.pk).exists()
    assert AuditEvent.objects.filter(report_id=recent.pk).exists()


def test_purge_stops_if_object_cannot_be_deleted(store: MemoryPhotoStore) -> None:
    old_case(store, 900)
    store.broken = True
    with pytest.raises(Exception, match="Broken"):
        retention.purge(store, execute=True)
    assert Report.objects.count() == Photo.objects.count() == 1


def test_security_headers(client: Client) -> None:
    for url in ("/", "/privacidad", "/cuenta/ingresar", "/no-existe"):
        response = client.get(url)
        policy = response["Content-Security-Policy"]
        assert "default-src 'none'" in policy
        assert "unsafe" not in policy
        assert response["X-Frame-Options"] == "DENY"
        assert response["Cache-Control"] == "no-store, private"
        assert response["Referrer-Policy"] == "same-origin"


def test_admin_site_is_absent(client: Client) -> None:
    assert client.get("/admin/").status_code == 404


def test_metrics_need_token(client: Client, settings: Any) -> None:
    new_report()
    assert client.get("/metricas").status_code == 404
    body = client.get("/metricas", HTTP_AUTHORIZATION=f"Bearer {settings.METRICS_TOKEN}")
    assert 'pulso_reports{status="new"} 1' in body.content.decode()


def test_health(client: Client) -> None:
    assert client.get("/salud/viva").json() == client.get("/salud/lista").json() == {"status": "ok"}


def test_demo_data_forbidden_in_production(settings: Any) -> None:
    settings.IS_PRODUCTION = True
    for command in ("seed_demo", "demo_codes"):
        with pytest.raises(CommandError):
            call_command(command)


def test_real_operation_requires_confirmed_data(settings: Any) -> None:
    settings.IS_PRODUCTION, settings.DEMO_MODE = True, False
    messages = " ".join(str(e.msg) for e in run_checks() if e.id == "pulso.E002")
    for name in ("SERVICE_HOURS", "DATA_CONTROLLER", "EMERGENCY_PHONE_VERIFIED"):
        assert name in messages


def test_emergency_link_only_when_verified(client: Client, settings: Any) -> None:
    settings.EMERGENCY_PHONE = "000"
    assert "tel:" not in client.get("/").content.decode()
    settings.EMERGENCY_PHONE_VERIFIED = True
    assert 'href="tel:000"' in client.get("/").content.decode()


def test_pwa_files(client: Client) -> None:
    manifest = client.get("/manifest.webmanifest").json()
    assert {i["sizes"] for i in manifest["icons"]} == {"192x192", "512x512"}
    worker = client.get("/sw.js")
    assert worker["Content-Type"].startswith("text/javascript")
    assert "/panel" not in worker.content.decode()
    assert "csrf" not in client.get("/sin-conexion").content.decode()


def test_no_missing_migrations() -> None:
    call_command("makemigrations", "--check", "--dry-run", stdout=io.StringIO())
