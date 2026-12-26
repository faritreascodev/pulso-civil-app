import base64
import hashlib
import hmac
import secrets

from django.conf import settings


def fingerprint(purpose: str, value: bytes | str) -> str:
    """HMAC-SHA256 con separación por propósito. Evita adivinar contenido desde la base."""
    data = value.encode() if isinstance(value, str) else value
    key = hashlib.sha256(f"{purpose}:{settings.FINGERPRINT_KEY}".encode()).digest()
    return hmac.new(key, data, hashlib.sha256).hexdigest()


def random_code(num_bytes: int = 12) -> str:
    """Código legible con ``num_bytes`` de entropía real (12 bytes = 96 bits = 20 letras)."""
    return base64.b32encode(secrets.token_bytes(num_bytes)).decode().rstrip("=")


def group_code(code: str, size: int = 4) -> str:
    return "-".join(code[i : i + size] for i in range(0, len(code), size))


def normalize_code(raw: str) -> str:
    return "".join(ch for ch in raw.upper() if ch.isalnum())
