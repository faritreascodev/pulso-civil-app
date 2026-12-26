import io
import logging
import re
import threading
import uuid
from datetime import timedelta
from typing import Any

import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone

from pulso.accounts import use_cases as accounts
from pulso.core.logs import SafeJsonFormatter
from pulso.reports.models import Report
from pulso.review.models import AuditEvent, Referral
from tests.conftest import SECRET_STORY, new_report, signed_in

pytestmark = pytest.mark.django_db
JSON = {"HTTP_ACCEPT": "application/json"}


def act(client: Client, report: Report, action: str, version: int, **data: str) -> Any:
    return client.post(
        f"/panel/{report.id}/acciones", {"action": action, "version": version, **data}
    )


def referral(**extra: str) -> dict[str, str]:
    now = timezone.localtime().strftime("%Y-%m-%dT%H:%M")
    return {
        "summary": "Resumen revisado",
        "entity": "Bomberos de prueba",
        "channel": "phone",
        "communicated_at": now,
        "reference": "Turno A",
        "confirmed": "1",
        **extra,
    }


def protected_urls(report: Report) -> list[tuple[str, str]]:
    return [
        ("get", "/panel"),
        ("get", "/panel/cambios"),
        ("get", "/panel/avisos"),
        ("post", f"/panel/avisos/{uuid.uuid4()}/reintentar"),
        ("get", f"/panel/{report.id}"),
        ("post", f"/panel/{report.id}/acciones"),
        ("get", f"/panel/{report.id}/derivar"),
        ("get", f"/panel/{report.id}/foto"),
        ("get", "/cuentas"),
        ("get", "/cuentas/invitar"),
        ("get", f"/cuentas/{uuid.uuid4()}"),
    ]


def test_every_private_route_needs_session_and_second_factor(supervisor: Any) -> None:
    report = new_report()
    for client in (Client(), signed_in(supervisor, mfa=False)):
        for method, url in protected_urls(report):
            response = getattr(client, method)(url)
            assert response.status_code == 303, url
            assert response["Location"].startswith("/cuenta/ingresar")
            assert getattr(client, method)(url, **JSON).status_code == 401


def test_roles_do_not_cross(operator: Any, account_admin: Any) -> None:
    report = new_report()
    admin, plain = signed_in(account_admin), signed_in(operator)
    for method, url in protected_urls(report):
        if url.startswith("/panel"):
            response = getattr(admin, method)(url)
            assert response.status_code == 403, url
            assert "RELATOSECRETO" not in response.content.decode()
        if url.startswith(("/cuentas", "/panel/avisos")):
            assert getattr(plain, method)(url).status_code == 403, url


def test_full_review_flow_with_history(operator: Any, supervisor: Any) -> None:
    report = new_report(alias="Vecina", place="Mercado")
    client = signed_in(operator)
    assert act(client, report, "take", 1).status_code == 303
    assert act(client, report, "prioritize", 2, priority="high").status_code == 303
    page = client.get(f"/panel/{report.id}/derivar").content.decode()
    draft = re.search(r"<textarea[^>]*>(.*?)</textarea>", page, re.S)
    assert draft
    assert "RELATOSECRETO" in draft[1]
    assert "Vecina" not in draft[1]
    assert act(client, report, "refer", 3, **referral()).status_code == 303
    assert act(client, report, "close", 4, reason="referral_done").status_code == 303
    assert act(client, report, "reopen", 5, reason="new_information").status_code == 403
    assert (
        act(signed_in(supervisor), report, "reopen", 5, reason="new_information").status_code == 303
    )

    report.refresh_from_db()
    assert (report.status, report.assignee, report.version) == ("in_review", None, 6)
    changes = AuditEvent.objects.filter(report=report).exclude(action="viewed")
    assert [(e.action, e.from_status, e.to_status) for e in changes] == [
        ("received", "", "new"),
        ("taken", "new", "in_review"),
        ("prioritized", "in_review", "in_review"),
        ("referred", "in_review", "referred"),
        ("closed", "referred", "closed"),
        ("reopened", "closed", "in_review"),
    ]
    assert all(e.actor_id for e in changes[1:])
    dump = str(list(AuditEvent.objects.values()))
    assert "RELATOSECRETO" not in dump
    assert "Vecina" not in dump


def test_referral_requires_real_communication(operator: Any) -> None:
    report = new_report()
    client = signed_in(operator)
    act(client, report, "take", 1)
    future = (timezone.localtime() + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
    for bad in (
        {"confirmed": ""},
        {"entity": ""},
        {"channel": "paloma"},
        {"reference": " "},
        {"communicated_at": future},
        {"communicated_at": "2026-99-99T00:00"},
        {"summary": ""},
    ):
        response = act(client, report, "refer", 2, **referral(**bad))
        assert response.status_code == 422, bad
    report.refresh_from_db()
    assert report.status == "in_review"
    assert not Referral.objects.exists()


def test_stale_version_and_foreign_case(operator: Any, operator2: Any) -> None:
    report = new_report()
    act(signed_in(operator), report, "take", 1)
    other = signed_in(operator2)
    stale = act(other, report, "take", 1)
    assert stale.status_code == 409
    assert "se adelantó" in stale.content.decode()
    assert act(other, report, "close", 2, reason="duplicate").status_code == 403
    assert act(other, report, "prioritize", 2, priority="low").status_code == 403
    assert act(other, report, "refer", 2, **referral()).status_code == 403
    assert act(other, report, "reassign", 2, assignee=str(operator2.pk)).status_code == 403
    report.refresh_from_db()
    assert (report.version, report.assignee) == (2, operator)


def test_tampered_state_is_refused(operator: Any) -> None:
    report = new_report()
    client = signed_in(operator)
    assert act(client, report, "close", 1, reason="duplicate").status_code == 403
    act(client, report, "take", 1)
    assert act(client, report, "close", 2, reason="referral_done").status_code == 409
    assert act(client, report, "prioritize", 2, priority="unset").status_code == 409
    assert act(client, report, "delete", 2).status_code == 400
    assert client.post(f"/panel/{report.id}/acciones", {"action": "take"}).status_code == 400


def test_supervisor_reassigns(
    operator: Any, operator2: Any, supervisor: Any, account_admin: Any
) -> None:
    report = new_report()
    act(signed_in(operator), report, "take", 1)
    boss = signed_in(supervisor)
    assert act(boss, report, "reassign", 2, assignee=str(account_admin.pk)).status_code == 409
    assert act(boss, report, "reassign", 2, assignee="x").status_code == 409
    assert act(boss, report, "reassign", 2, assignee=str(operator2.pk)).status_code == 303
    assert act(signed_in(operator), report, "close", 3, reason="duplicate").status_code == 403
    assert act(signed_in(operator2), report, "close", 3, reason="duplicate").status_code == 303


@pytest.mark.django_db(transaction=True)
def test_two_operators_take_at_once(operator: Any, operator2: Any) -> None:
    report = new_report()
    clients = [signed_in(operator), signed_in(operator2)]
    gate = threading.Barrier(2)
    codes: list[int] = []

    def take(client: Client) -> None:
        try:
            gate.wait()
            codes.append(act(client, report, "take", 1).status_code)
        finally:
            connection.close()

    threads = [threading.Thread(target=take, args=(c,)) for c in clients]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert sorted(codes) == [303, 409]
    assert AuditEvent.objects.filter(report=report, action="taken").count() == 1


def test_revocation_is_immediate(operator: Any, account_admin: Any) -> None:
    client = signed_in(operator)
    assert client.get("/panel").status_code == 200
    accounts.set_active(account_admin, operator, False)
    assert client.get("/panel").status_code == 303


def test_role_removed_mid_session(operator: Any) -> None:
    client = signed_in(operator)
    type(operator).objects.filter(pk=operator.pk).update(is_operator=False)
    assert client.get("/panel").status_code == 403


def test_idle_session_expires_despite_polling(operator: Any, settings: Any) -> None:
    client = signed_in(operator)
    session = client.session
    session["last_seen"] -= settings.STAFF_IDLE_SECONDS - 5
    session.save()
    since = {"since": timezone.now().isoformat()}
    assert client.get("/panel/cambios", since, **JSON).status_code == 200
    session = client.session
    session["last_seen"] -= 10
    session.save()
    assert client.get("/panel/cambios", since, **JSON).status_code == 401


def test_order_filters_and_cursor(operator: Any) -> None:
    now = timezone.now()
    for index in range(30):
        report = new_report(f"caso {index:02d}", **({"place": "Plaza"} if index % 2 else {}))
        Report.objects.filter(pk=report.pk).update(created_at=now - timedelta(minutes=index))
    urgent = new_report("urgente revisado")
    Report.objects.filter(pk=urgent.pk).update(
        status="in_review", priority="high", assignee=operator, created_at=now
    )
    client = signed_in(operator)
    seen: list[str] = []
    url = "/panel"
    while url:
        body = client.get(url).content.decode()
        seen += re.findall(r'row__story">([^<]+)<', body)
        following = re.search(r'<a href="(/panel\?[^"]*cursor=[^"]+)">Ver más', body)
        url = following[1].replace("&amp;", "&") if following else ""
    assert seen == [f"caso {i:02d}" for i in range(30)] + ["urgente revisado"]

    only = client.get("/panel?location=yes&status=new").content.decode()
    assert len(re.findall(r'class="row row--', only)) == 15
    assert "caso 00" not in re.findall(r'row__story">([^<]+)<', only)
    assert "caso 03" not in client.get("/panel?mine=1").content.decode()
    assert client.get("/panel?cursor=basura&status=x").status_code == 200
    detail = client.get(f"/panel/{urgent.id}?status=in_review").content.decode()
    assert f'href="/panel?status=in_review#caso-{urgent.id}"' in detail


def test_polling_counts_late_commits(operator: Any) -> None:
    client = signed_in(operator)
    page = client.get("/panel").content.decode()
    since = re.search(r'data-since="([^"]+)"', page)
    base = re.search(r'data-received="(\d+)"', page)
    assert since
    assert base
    report = new_report()
    # Confirmado ahora, con hora anterior a la carga de la página.
    Report.objects.filter(pk=report.pk).update(created_at=timezone.now() - timedelta(seconds=30))
    answer = client.get("/panel/cambios", {"since": since[1]}, **JSON).json()
    assert answer["received"] - int(base[1]) == 1
    assert set(answer) == {"received", "changed", "synced_at"}
    assert client.get("/panel/cambios", {"since": "x"}, **JSON).status_code == 400


def test_logs_hold_no_case_content(operator: Any) -> None:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(SafeJsonFormatter())
    loggers = [logging.getLogger(), logging.getLogger("django")]
    for logger in loggers:
        logger.addHandler(handler)
    try:
        report = new_report(SECRET_STORY, alias="ALIASSECRETO", place="LUGARSECRETO")
        client = signed_in(operator)
        client.get(f"/panel/{report.id}")
        act(client, report, "take", 1)
        client.get(f"/panel/{report.id}/no-existe")
    finally:
        for logger in loggers:
            logger.removeHandler(handler)
    text = stream.getvalue()
    assert "SECRETO" not in text
    assert str(report.id) not in text
    assert '"route": "case"' in text
