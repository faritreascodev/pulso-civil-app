import re
import sys
import tarfile
from typing import Any

from django.core.management.base import BaseCommand, CommandError

from pulso.reports.photo_store import get_photo_store

KEY = re.compile(r"[0-9a-f]{48}\.jpg")


class Command(BaseCommand):
    help = "Restaura en el bucket configurado un tar creado por export_photos."

    def handle(self, *args: Any, **options: Any) -> None:
        store = get_photo_store()
        count = 0
        with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
            for member in archive:
                source = archive.extractfile(member)
                if source is None or not KEY.fullmatch(member.name):
                    raise CommandError("La copia contiene un nombre inesperado.")
                store.put(member.name, source.read())
                count += 1
        self.stdout.write(f"Fotos restauradas: {count}")
