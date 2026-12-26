from ipaddress import IPv6Address, ip_address, ip_network

from django.conf import settings
from django.http import HttpRequest


def _trusted(address: str) -> bool:
    try:
        parsed = ip_address(address)
    except ValueError:
        return False
    return any(parsed in network for network in settings.TRUSTED_PROXY_NETWORKS)


def client_origin(request: HttpRequest) -> str:
    """Origen para cuotas. X-Forwarded-For solo se usa si quien conecta es un proxy conocido."""
    address = request.META.get("REMOTE_ADDR", "") or "0.0.0.0"  # noqa: S104
    if _trusted(address):
        chain = [p.strip() for p in request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")]
        for candidate in reversed([p for p in chain if p]):
            address = candidate
            if not _trusted(candidate):
                break
    try:
        parsed = ip_address(address)
    except ValueError:
        return "invalid"
    if isinstance(parsed, IPv6Address):
        # Un hogar suele recibir un /64 completo.
        return str(ip_network(f"{parsed}/64", strict=False))
    return str(parsed)
