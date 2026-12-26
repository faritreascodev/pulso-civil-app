import time
from collections.abc import Callable

from django.conf import settings
from django.contrib.auth import logout
from django.http import HttpRequest, HttpResponse


class StaffSessionMiddleware:
    """Cierra sesiones de personal por inactividad. El sondeo automático no cuenta como uso."""

    PASSIVE_ROUTES = frozenset({"/panel/cambios"})

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if request.user.is_authenticated:
            now = int(time.time())
            last = int(request.session.get("last_seen", now))
            started = int(request.session.get("login_at", now))
            if (
                now - last > settings.STAFF_IDLE_SECONDS
                or now - started > settings.SESSION_COOKIE_AGE
            ):
                logout(request)
            elif request.path not in self.PASSIVE_ROUTES and (
                "last_seen" not in request.session or now - last >= 60
            ):
                request.session["last_seen"] = now
        return self.get_response(request)
