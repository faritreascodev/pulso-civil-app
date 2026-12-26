import re
import secrets
import threading
from typing import Any

import pytest
from django.db import IntegrityError, OperationalError, connection
from django.test import Client

from pulso.notifications.models import OutboxEvent
from pulso.reports.models import Report
from pulso.review.models import AuditEvent
from tests.conftest import new_report, signed_in

JSON = {"HTTP_ACCEPT": "application/json"}
pytestmark = pytest.mark.django_db


def payload(**extra: str) -> dict[str, str]:
    return {"story": "Hay humo", "idempotency_key": secrets.token_urlsafe(32), **extra}


def test_text_only_without_js_or_account(operator: Any) -> None:
    client = Client(enforce_csrf_checks=True)
    page = client.get("/").content.decode()
    token = re.search(r'csrfmiddlewaretoken" value="([^"]+)', page)
    key = re.search(r'idempotency_key" value="([^"]+)', page)
    assert token
    assert key
    data = {
        "csrfmiddlewaretoken": token[1],
        "idempotency_key": key[1],
        "story": "Se derrumbó una pared",
    }
    response = client.post("/reportes", data)
    assert (response.status_code, response["Location"]) == (303, "/recibo")

    receipt = client.get("/recibo").content.decode()
    assert "Reporte recibido" in receipt
    assert "Aún no lo ha revisado una persona" in receipt
    report = Report.objects.get()
    assert report.receipt_code[:4] in receipt
    assert OutboxEvent.objects.filter(report=report).count() == 1
    assert AuditEvent.objects.filter(report=report, action="received").count() == 1
    tray = signed_in(operator).get("/panel").content.decode()
    assert "Se derrumbó una pared" in tray
    assert "Falta ubicación" in tray


def test_csrf_is_enforced() -> None:
    response = Client(enforce_csrf_checks=True).post("/reportes", payload())
    assert response.status_code == 403
    assert not Report.objects.exists()


def test_json_created_then_replayed(client: Client) -> None:
    data = payload()
    first = client.post("/reportes", data, **JSON)
    again = Client().post("/reportes", data, **JSON)  # Otra sesión: se perdió la respuesta.
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json()["code"] == again.json()["code"]
    assert Report.objects.count() == OutboxEvent.objects.count() == 1


def test_same_key_other_content_conflicts(client: Client) -> None:
    data = payload()
    client.post("/reportes", data)
    changed = {**data, "story": "Otro texto"}
    api = client.post("/reportes", changed, **JSON)
    html = client.post("/reportes", changed)
    assert (api.status_code, html.status_code) == (409, 409)
    assert api.json()["new_key"] != data["idempotency_key"]
    assert "Otro texto" in html.content.decode()
    assert data["idempotency_key"] not in html.content.decode()
    assert Report.objects.count() == 1


def test_field_errors_keep_text_and_key(client: Client) -> None:
    data = payload(alias="x" * 61)
    html = client.post("/reportes", data)
    assert html.status_code == 422
    body = html.content.decode()
    assert "Hay humo" in body
    assert data["idempotency_key"] in body
    api = client.post("/reportes", data, **JSON)
    assert set(api.json()["fields"]) == {"alias"}


def test_unexpected_control_field_rejected(client: Client) -> None:
    response = client.post("/reportes", payload(priority="high"), **JSON)
    assert response.status_code == 422
    assert not Report.objects.exists()


def test_story_is_escaped(operator: Any) -> None:
    report = new_report("<script>alert(1)</script>")
    body = signed_in(operator).get(f"/panel/{report.id}").content.decode()
    assert "<script>alert(1)" not in body
    assert "&lt;script&gt;alert(1)" in body


def test_rate_limit_tells_when_to_retry(client: Client, settings: Any) -> None:
    settings.RATE_REPORTS_PER_SESSION = 2
    settings.RATE_WINDOW_SECONDS = 86400
    kept = payload()
    assert client.post("/reportes", kept, **JSON).status_code == 201
    assert client.post("/reportes", payload(), **JSON).status_code == 201
    blocked = client.post("/reportes", payload(), **JSON)
    assert blocked.status_code == 429
    assert int(blocked["Retry-After"]) > 0
    # Repetir un envío ya recibido nunca se bloquea.
    assert client.post("/reportes", kept, **JSON).status_code == 200


def test_shared_network_quota_is_independent_of_session(settings: Any) -> None:
    settings.RATE_REPORTS_PER_ORIGIN = 3
    settings.RATE_WINDOW_SECONDS = 86400
    codes = [Client().post("/reportes", payload(), **JSON).status_code for _ in range(4)]
    assert codes == [201, 201, 201, 429]


def test_failure_after_insert_rolls_everything_back(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def explode(report_id: object) -> None:
        raise IntegrityError("aviso")

    monkeypatch.setattr("pulso.notifications.outbox.enqueue", explode)
    client.raise_request_exception = False
    response = client.post("/reportes", payload(), **JSON)
    assert response.status_code == 500
    assert "code" not in response.json()
    assert not Report.objects.exists()
    assert not AuditEvent.objects.exists()


def test_database_down_is_503_and_never_success(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def down(*args: object) -> None:
        raise OperationalError("secreto")

    monkeypatch.setattr("pulso.web.views.public.find_by_key", down)
    client.raise_request_exception = False
    api = client.post("/reportes", payload(), **JSON)
    html = client.post("/reportes", payload())
    assert (api.status_code, html.status_code) == (503, 503)
    assert api["Retry-After"]
    assert "secreto" not in api.content.decode() + html.content.decode()


def test_receipt_code_grants_no_access(client: Client) -> None:
    client.post("/reportes", payload())
    assert client.get("/recibo").status_code == 200
    stranger = Client().get("/recibo")
    assert stranger.status_code == 404
    assert Report.objects.get().receipt_code[:4] not in stranger.content.decode()


def test_receipt_stops_saying_unreviewed(client: Client) -> None:
    client.post("/reportes", payload())
    Report.objects.update(status="in_review")
    body = client.get("/recibo").content.decode()
    assert re.search(r"data-receipt-pending\s+hidden", body)


@pytest.mark.django_db(transaction=True)
def test_concurrent_double_submit_creates_one_case() -> None:
    data = payload()
    results: list[tuple[int, str]] = []
    gate = threading.Barrier(8)

    def send() -> None:
        try:
            gate.wait()
            response = Client().post("/reportes", data, **JSON)
            results.append((response.status_code, response.json().get("code", "")))
        finally:
            connection.close()

    threads = [threading.Thread(target=send) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert sorted(status for status, _ in results) == [200] * 7 + [201]
    assert len({code for _, code in results}) == 1
    assert Report.objects.count() == OutboxEvent.objects.count() == 1
