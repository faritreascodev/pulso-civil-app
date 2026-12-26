"""Validación y normalización del relato ciudadano. Funciones puras."""

import json
import math
import re
import unicodedata
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from decimal import Decimal, InvalidOperation

STORY_MAX, ALIAS_MAX, PLACE_MAX = 600, 60, 180
ACCURACY_MAX_M = 100_000
FIELDS = frozenset({"story", "alias", "place", "latitude", "longitude", "accuracy"})
KEY_PATTERN = re.compile(r"[A-Za-z0-9_-]{32,64}")


class InvalidSubmission(Exception):
    def __init__(self, errors: dict[str, str]) -> None:
        super().__init__("invalid submission")
        self.errors = errors


@dataclass(frozen=True)
class Submission:
    story: str
    alias: str = ""
    place: str = ""
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    accuracy_m: int | None = None

    def canonical(self) -> str:
        return json.dumps(asdict(self), sort_keys=True, default=str, ensure_ascii=False)


def _clean(raw: str, *, multiline: bool) -> str:
    text = unicodedata.normalize("NFC", raw).replace("\r\n", "\n").replace("\r", "\n")
    if not multiline:
        text = " ".join(text.split())
    # Zs, separadores y formato invisible no cuentan como relato útil al inicio ni al final.
    return text.strip().strip("\u200b\u200c\u200d\ufeff\u2060").strip()


def _has_control(text: str) -> bool:
    bidi = "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"
    return any((unicodedata.category(ch) == "Cc" and ch not in "\n\t") or ch in bidi for ch in text)


def _number(raw: str) -> Decimal | None:
    try:
        value = Decimal(raw)
    except InvalidOperation:
        return None
    return value if value.is_finite() else None


def parse_submission(data: Mapping[str, str]) -> Submission:
    errors: dict[str, str] = {}
    if set(data) - FIELDS:
        errors["form"] = "El formulario contiene campos que no reconocemos. Recarga la página."

    story = _clean(data.get("story", ""), multiline=True)
    alias = _clean(data.get("alias", ""), multiline=False)
    place = _clean(data.get("place", ""), multiline=False)

    if not story:
        errors["story"] = "Escribe qué pasó para poder enviar el reporte."
    elif len(story) > STORY_MAX:
        errors["story"] = f"El relato tiene {len(story)} caracteres. El máximo es {STORY_MAX}."
    if len(alias) > ALIAS_MAX:
        errors["alias"] = f"Usa como máximo {ALIAS_MAX} caracteres."
    if len(place) > PLACE_MAX:
        errors["place"] = f"Usa como máximo {PLACE_MAX} caracteres."
    for name, text in (("story", story), ("alias", alias), ("place", place)):
        if _has_control(text):
            errors[name] = "El texto contiene caracteres que no se pueden guardar."

    raw = {name: data.get(name, "").strip() for name in ("latitude", "longitude", "accuracy")}
    latitude = longitude = accuracy = None
    if any(raw.values()):
        latitude, longitude, accuracy = (_number(raw[n]) for n in raw)
        if (
            latitude is None
            or longitude is None
            or accuracy is None
            or not -90 <= latitude <= 90
            or not -180 <= longitude <= 180
            or not 0 <= accuracy <= ACCURACY_MAX_M
        ):
            errors["location"] = (
                "La ubicación recibida no es válida. Quítala y escribe una referencia del lugar."
            )
    if errors:
        raise InvalidSubmission(errors)
    step = Decimal("0.00001")  # Cerca de un metro: más decimales no aportan.
    return Submission(
        story=story,
        alias=alias,
        place=place,
        latitude=latitude.quantize(step) if latitude is not None else None,
        longitude=longitude.quantize(step) if longitude is not None else None,
        accuracy_m=math.ceil(accuracy) if accuracy is not None else None,
    )


def valid_key(key: str) -> bool:
    return bool(KEY_PATTERN.fullmatch(key))
