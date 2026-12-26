import io
import sys
import tarfile
from datetime import timedelta
from typing import Any

from django.core.management.base import BaseCommand
from django.utils import timezone

from pulso.reports.photo_store import get_photo_store


class Command(BaseCommand):
    help = "Escribe todas las fotos como tar por la salida estándar, para cifrarlas al vuelo."

    def handle(self, *args: Any, **options: Any) -> None:
        store = get_photo_store()
        count = 0
        with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as archive:
            for key in store.keys_older_than(timezone.now() + timedelta(days=1)):
                data = store.get(key)
                info = tarfile.TarInfo(key)
                info.size = len(data)
                archive.addfile(info, io.BytesIO(data))
                count += 1
        self.stderr.write(f"Fotos copiadas: {count}")
