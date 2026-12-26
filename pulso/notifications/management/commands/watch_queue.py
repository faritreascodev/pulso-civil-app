import logging
import signal
import threading
import time
from argparse import ArgumentParser
from typing import Any

from django.conf import settings
from django.core.mail import EmailMessage
from django.core.management.base import BaseCommand
from django.db import InterfaceError, OperationalError, close_old_connections

from pulso.core.logs import log
from pulso.notifications.health import queue_health
from pulso.notifications.ports import AlertError
from pulso.notifications.senders import send_or_raise

logger = logging.getLogger("pulso.monitor")
REMIND_SECONDS = 1800


class Command(BaseCommand):
    help = "Vigila el worker desde otro proceso y avisa al responsable técnico."

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--once", action="store_true", help="Revisa una vez; 1 si hay fallos")

    def handle(self, *args: Any, **options: Any) -> None:
        if options["once"]:
            problems = self.problems()
            self.stdout.write("\n".join(problems) or "Cola y worker en orden.")
            if problems:
                raise SystemExit(1)
            return
        stop = threading.Event()
        for name in (signal.SIGTERM, signal.SIGINT):
            signal.signal(name, lambda *_: stop.set())
        notified_at: float | None = None
        stop.wait(settings.WORKER_STALE_SECONDS)  # Margen de arranque.
        while not stop.is_set():
            problems = self.problems()
            now = time.monotonic()
            if problems:
                log(logger, "queue_unhealthy", logging.ERROR, problems=len(problems))
                if (notified_at is None or now - notified_at > REMIND_SECONDS) and self.notify(
                    "Pulso Civil: falla en los avisos", problems
                ):
                    notified_at = now
            elif notified_at is not None and self.notify(
                "Pulso Civil: avisos recuperados",
                ["La cola y el worker funcionan de nuevo."],
            ):
                notified_at = None
            stop.wait(30)

    def problems(self) -> list[str]:
        try:
            close_old_connections()
            return queue_health().problems
        except (OperationalError, InterfaceError):
            return ["La base de datos no responde."]

    def notify(self, subject: str, lines: list[str]) -> bool:
        body = "\n".join(lines) + "\n\nLos reportes siguen visibles en la bandeja del panel.\n"
        try:
            send_or_raise(EmailMessage(subject=subject, body=body, to=[settings.MONITOR_EMAIL]))
        except AlertError as error:
            log(logger, "monitor_mail_failed", logging.ERROR, code=error.code)
            return False
        return True
