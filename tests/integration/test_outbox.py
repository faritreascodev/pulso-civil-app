import re
import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest
from django.core.management import call_command
from django.utils import timezone

from pulso.notifications import outbox
from pulso.notifications.health import queue_health
from pulso.notifications.models import OutboxEvent, WorkerPulse
from pulso.notifications.ports import Alert, AlertError
from pulso.notifications.senders import SmtpAlertSender
from pulso.notifications.worker import beat, deliver_due
from pulso.reports.models import Report
from tests.conftest import new_report, signed_in

pytestmark = pytest.mark.django_db


class FakeSender:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.sent: list[Alert] = []

    def send(self, alert: Alert) -> None:
        if self.error:
            raise self.error
        self.sent.append(alert)


def make_due() -> None:
    OutboxEvent.objects.update(next_attempt_at=timezone.now())


def test_delivers_once() -> None:
    new_report()
    sender = FakeSender()
    assert deliver_due(sender) == 1
    assert deliver_due(sender) == 0
    event = OutboxEvent.objects.get()
    assert (event.status, event.attempts, len(sender.sent)) == ("sent", 1, 1)


def test_backoff_then_failed_queue_and_supervised_retry(operator: Any, supervisor: Any) -> None:
    new_report()
    sender = FakeSender(AlertError("smtp_451"))
    waits = []
    for _ in range(6):
        before = timezone.now()
        deliver_due(sender)
        event = OutboxEvent.objects.get()
        waits.append(round((event.next_attempt_at - before).total_seconds() / 60))
        make_due()
    assert waits == [1, 5, 15, 30, 60, 0]
    assert (event.status, event.last_error) == ("failed", "smtp_451")
    assert deliver_due(sender) == 0
    assert Report.objects.count() == 1

    url = f"/panel/avisos/{event.id}/reintentar"
    assert signed_in(operator).post(url).status_code == 403
    boss = signed_in(supervisor)
    assert "smtp_451" in boss.get("/panel/avisos").content.decode()
    assert boss.post(url).status_code == 303
    good = FakeSender()
    assert deliver_due(good) == 1
    assert OutboxEvent.objects.get().status == "sent"
    assert event.report.history.filter(action="alert_retried", actor=supervisor).exists()


def test_lease_is_exclusive_and_recoverable() -> None:
    new_report()
    dead = outbox.claim_batch()[0]
    assert outbox.claim_batch() == []
    OutboxEvent.objects.update(lease_expires_at=timezone.now() - timedelta(seconds=1))
    alive = outbox.claim_batch()[0]
    assert alive.pk == dead.pk
    # El worker que revivió no puede confirmar con un arrendamiento perdido.
    assert not outbox.confirm(dead)
    assert not outbox.reject(dead, "tarde")
    assert outbox.confirm(alive)


def test_crash_loop_ends_in_failed_queue() -> None:
    new_report()
    for _ in range(7):
        outbox.claim_batch()
        OutboxEvent.objects.update(lease_expires_at=timezone.now() - timedelta(seconds=1))
    event = OutboxEvent.objects.get()
    assert (event.status, event.last_error) == ("failed", "lease_expired")


def test_unexpected_error_does_not_stop_the_batch() -> None:
    new_report()
    new_report()
    assert deliver_due(FakeSender(RuntimeError("x"))) == 2
    assert set(OutboxEvent.objects.values_list("status", "last_error")) == {
        ("pending", "RuntimeError")
    }


@pytest.mark.django_db(transaction=True)
def test_locked_rows_are_skipped() -> None:
    import threading

    from django.db import connection, transaction

    new_report()
    new_report()
    taken: list[int] = []
    with transaction.atomic():
        OutboxEvent.objects.select_for_update().order_by("created_at").first()

        def other() -> None:
            taken.append(len(outbox.claim_batch()))
            connection.close()

        thread = threading.Thread(target=other)
        thread.start()
        thread.join(timeout=4)
    assert taken == [1]


def test_smtp_down_keeps_report_and_reschedules(settings: Any) -> None:
    settings.EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    settings.EMAIL_HOST, settings.EMAIL_PORT = "127.0.0.1", 1
    new_report()
    deliver_due(SmtpAlertSender())
    event = OutboxEvent.objects.get()
    assert (event.status, event.last_error) == ("pending", "ConnectionRefusedError")
    assert Report.objects.count() == 1


def test_real_email_has_no_case_data(settings: Any) -> None:
    settings.EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    report = new_report(alias="ALIASSECRETO", place="LUGARSECRETO")
    deliver_due(SmtpAlertSender())
    event = OutboxEvent.objects.get()
    assert event.status == "sent"
    api = "http://mailpit:8025/api/v1"
    found = httpx.get(f"{api}/search", params={"query": f"message-id:{event.id}"}).json()
    assert found["messages_count"] == 1
    raw = httpx.get(f"{api}/message/{found['messages'][0]['ID']}/raw").text
    assert f"/panel/{report.id}" in raw
    assert not re.search("SECRETO", raw)
    assert report.receipt_code not in raw


def test_sender_without_configuration_never_pretends(settings: Any) -> None:
    settings.GUARD_EMAIL = ""
    with pytest.raises(AlertError):
        SmtpAlertSender().send(Alert(uuid.uuid4(), uuid.uuid4()))


def test_monitor_detects_dead_worker_and_late_queue(client: Any) -> None:
    beat()
    assert queue_health().healthy
    assert client.get("/salud/avisos").status_code == 200
    new_report()
    OutboxEvent.objects.update(created_at=timezone.now() - timedelta(minutes=3))
    assert queue_health().late
    OutboxEvent.objects.update(status="sent")
    WorkerPulse.objects.update(beat_at=timezone.now() - timedelta(minutes=2))
    assert not queue_health().worker_alive
    assert client.get("/salud/avisos").status_code == 503
    with pytest.raises(SystemExit):
        call_command("watch_queue", "--once")
