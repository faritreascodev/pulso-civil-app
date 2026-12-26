from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from pulso.reports.photo_store import S3PhotoStore


class Command(BaseCommand):
    help = "Crea el bucket privado local si no existe."

    def handle(self, *args: Any, **options: Any) -> None:
        if settings.IS_PRODUCTION and not options.get("force"):
            raise CommandError("En producción el bucket se crea con la infraestructura.")
        S3PhotoStore().ensure_bucket()
        self.stdout.write("Bucket listo.")
