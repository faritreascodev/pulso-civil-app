import logging
import signal
import threading
from argparse import ArgumentParser
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import InterfaceError, OperationalError, close_old_connections

from pulso.core.logs import log
from pulso.notifications.senders import get_alert_sender
from pulso.notifications.worker import CleanupTimer, beat, deliver_due

logger = logging.getLogger("pulso.worker")


class Command(BaseCommand):
    help = "Entrega avisos pendientes y hace limpieza periódica."

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--once", action="store_true", help="Procesa un lote y termina")

    def handle(self, *args: Any, **options: Any) -> None:
        sender = get_alert_sender()
        if options["once"]:
            beat()
            self.stdout.write(f"Avisos procesados: {deliver_due(sender)}")
            return
        stop = threading.Event()
        for name in (signal.SIGTERM, signal.SIGINT):
            signal.signal(name, lambda *_: stop.set())
        timer = CleanupTimer()
        log(logger, "worker_started")
        while not stop.is_set():
            try:
                close_old_connections()
                beat()
                if deliver_due(sender):
                    continue
                timer.run_if_due()
            except (OperationalError, InterfaceError):
                log(logger, "worker_database_unavailable", logging.ERROR)
                stop.wait(5)
            stop.wait(settings.WORKER_POLL_SECONDS)
        log(logger, "worker_stopped")
