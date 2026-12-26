from collections.abc import Iterator
from datetime import datetime
from typing import Protocol


class PhotoStoreError(Exception):
    """Fallo del almacenamiento. ``code`` es técnico y no contiene claves ni contenido."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class PhotoStore(Protocol):
    """Almacén privado de imágenes saneadas.

    Garantías de todo adaptador: ``put`` no publica el objeto, ``delete`` es idempotente y todo
    fallo se expresa como PhotoStoreError sin revelar la clave.
    """

    def put(self, key: str, data: bytes) -> None: ...

    def get(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None: ...

    def keys_older_than(self, moment: datetime) -> Iterator[str]: ...
