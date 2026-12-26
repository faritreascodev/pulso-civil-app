from argparse import ArgumentParser
from typing import Any

from django.core.management.base import BaseCommand

from pulso.reports.photo_store import get_photo_store
from pulso.reports.retention import purge


class Command(BaseCommand):
    help = "Aplica la retención. Sin --execute solo informa qué se borraría."

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--execute", action="store_true", help="Borra de forma definitiva")

    def handle(self, *args: Any, **options: Any) -> None:
        summary = purge(get_photo_store(), execute=options["execute"])
        mode = "Borrado" if options["execute"] else "Simulación, nada borrado"
        self.stdout.write(
            f"{mode}. Reportes: {summary.reports}. Fotos: {summary.photos}. "
            f"Eventos de historial: {summary.audit_events}. Objetos huérfanos: {summary.orphans}."
        )
