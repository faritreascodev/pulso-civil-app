import subprocess
import sys
import threading
from dataclasses import dataclass
from pathlib import Path

from django.conf import settings

WALL_SECONDS = 20
_WORKER = Path(__file__).with_name("image_worker.py")
_slots = threading.BoundedSemaphore(2)

MESSAGES = {
    "type": "El archivo no es una foto JPEG, PNG o WebP.",
    "pixels": "La foto supera los 20 megapíxeles. Elige una más pequeña.",
    "animated": "No se aceptan imágenes animadas. Elige una foto fija.",
    "corrupt": "No pudimos leer la foto. Prueba con otra.",
    "size": "La foto supera los 8 MB. Elige una más pequeña.",
    "empty": "Elige una foto antes de enviarla.",
}


class InvalidImage(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code
        self.message = MESSAGES[code]


class ImageServiceBusy(Exception):
    pass


@dataclass(frozen=True)
class CleanImage:
    data: bytes
    width: int
    height: int


def sanitize(raw: bytes) -> CleanImage:
    if not raw:
        raise InvalidImage("empty")
    if len(raw) > settings.MAX_PHOTO_BYTES:
        raise InvalidImage("size")
    if not _slots.acquire(timeout=8):
        raise ImageServiceBusy
    try:
        done = subprocess.run(  # noqa: S603 - ejecutable y argumentos fijos
            [sys.executable, "-I", str(_WORKER), str(settings.MAX_PHOTO_PIXELS)],
            input=raw,
            capture_output=True,
            timeout=WALL_SECONDS,
            env={},
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise InvalidImage("corrupt") from None
    finally:
        _slots.release()
    header, _, body = done.stdout.partition(b"\n")
    if done.returncode != 0 or not header:
        raise InvalidImage("corrupt")
    first, second = header.decode().split(" ")
    if first == "error":
        raise InvalidImage(second)
    return CleanImage(data=body, width=int(first), height=int(second))
