import logging
import time
import uuid
from collections.abc import Callable

from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.utils.cache import patch_vary_headers

from .logs import log

logger = logging.getLogger("pulso.http")
GetResponse = Callable[[HttpRequest], HttpResponse]

CSP = "; ".join(
    [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' blob:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
    ]
)


class RequestLogMiddleware:
    """Una línea por solicitud con el nombre de ruta, nunca la URL, la consulta ni el origen."""

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        request_id = uuid.uuid4().hex
        started = time.perf_counter()
        response = self.get_response(request)
        response["X-Request-ID"] = request_id
        match = request.resolver_match
        if not request.path.startswith((settings.STATIC_URL, "/salud/")):
            log(
                logger,
                "http_request",
                request_id=request_id,
                method=request.method,
                route=match.view_name if match else "unmatched",
                status=response.status_code,
                ms=round((time.perf_counter() - started) * 1000, 1),
            )
        return response


class SecurityHeadersMiddleware:
    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        response.setdefault("Content-Security-Policy", CSP)
        response.setdefault("X-Frame-Options", "DENY")
        response.setdefault("Cross-Origin-Resource-Policy", "same-origin")
        response.setdefault(
            "Permissions-Policy", "geolocation=(self), camera=(), microphone=(), payment=()"
        )
        if not request.path.startswith(settings.STATIC_URL):
            # Todo lo dinámico es sensible salvo que la vista declare lo contrario.
            response.setdefault("Cache-Control", "no-store, private")
            patch_vary_headers(response, ["Cookie", "Accept"])
        return response


class BodyLimitMiddleware:
    """Corta cuerpos grandes antes de que CSRF o la vista los lean."""

    PHOTO_PATH = "/reportes/foto"
    MULTIPART_OVERHEAD = 16 * 1024

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        try:
            length = int(request.META.get("CONTENT_LENGTH") or 0)
        except ValueError:
            length = 0
        limit = settings.MAX_FORM_BYTES
        if request.path == self.PHOTO_PATH:
            limit = settings.MAX_PHOTO_BYTES + self.MULTIPART_OVERHEAD
        if length > limit:
            from pulso.web.views.errors import payload_too_large

            return payload_too_large(request)
        return self.get_response(request)
