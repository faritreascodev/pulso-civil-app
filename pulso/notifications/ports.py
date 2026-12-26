import uuid
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Alert:
    """Lo único que puede salir del sistema: identificadores, nunca contenido del caso."""

    event_id: uuid.UUID
    report_id: uuid.UUID


class AlertError(Exception):
    """Entrega fallida y reintentable. ``code`` es técnico, sin destinatarios ni contenido."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code[:80]


class AlertSender(Protocol):
    """Canal de aviso.

    Garantías de todo adaptador: volver sin excepción significa que el proveedor aceptó el
    aviso; todo fallo es AlertError; el mensaje no incluye datos del caso; repetir el mismo
    evento es seguro y conserva el identificador para reconocer duplicados.
    """

    def send(self, alert: Alert) -> None: ...
