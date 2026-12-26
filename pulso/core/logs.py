"""Registros estructurados sin contenido de casos.

Los mensajes de terceros pueden interpolar rutas, valores SQL o filas completas. Por eso solo
los registros propios (``pulso.*``) publican campos, y de una excepción se conserva el tipo y
los marcos de pila, nunca su texto.
"""

import json
import logging
import traceback
from datetime import UTC, datetime
from typing import Any


class SafeJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        own = record.name.startswith("pulso")
        entry: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "event": str(record.msg),
        }
        if own:
            entry.update(getattr(record, "fields", {}))
        if record.exc_info and record.exc_info[0]:
            entry["exception"] = record.exc_info[0].__name__
            entry["frames"] = [
                f"{frame.filename.rsplit('/', 3)[-1]}:{frame.lineno}:{frame.name}"
                for frame in traceback.extract_tb(record.exc_info[2])[-8:]
            ]
        return json.dumps(entry, ensure_ascii=False, default=str)


def log(logger: logging.Logger, event: str, level: int = logging.INFO, **fields: Any) -> None:
    """Registra un evento. Los campos deben ser técnicos: nunca relato, alias ni coordenadas."""
    logger.log(level, event, extra={"fields": fields})
