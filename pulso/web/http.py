"""Utilidades HTTP compartidas por las vistas."""

from collections.abc import Callable
from functools import wraps
from typing import Any
from urllib.parse import urlencode

from django.core.exceptions import PermissionDenied
from django.http import HttpRequest, HttpResponse, HttpResponseRedirect, JsonResponse
from django.shortcuts import render
from django.urls import reverse

from pulso.accounts.models import User
from pulso.core.ratelimit import RateLimited

View = Callable[..., HttpResponse]


class SeeOther(HttpResponseRedirect):
    status_code = 303


def wants_json(request: HttpRequest) -> bool:
    return "application/json" in request.headers.get("Accept", "")


def current_user(request: HttpRequest) -> User:
    """Persona autenticada con segundo factor. Usar solo detrás de ``staff_only``."""
    user = request.user
    if not isinstance(user, User):
        # request.user es un objeto perezoso; se desenvuelve al acceder a sus atributos.
        raise PermissionDenied
    return user


def staff_only(allowed: Callable[[User], bool]) -> Callable[[View], View]:
    """Deniega por defecto: exige sesión, segundo factor verificado y permiso explícito."""

    def decorate(view: View) -> View:
        @wraps(view)
        def guarded(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
            user: Any = request.user
            if not (user.is_authenticated and user.is_verified()):
                if wants_json(request):
                    return JsonResponse({"error": "session"}, status=401)
                target = reverse("login")
                if request.method == "GET":
                    target += "?" + urlencode({"next": request.get_full_path()})
                return SeeOther(target)
            if not allowed(user):
                raise PermissionDenied
            return view(request, *args, **kwargs)

        return guarded

    return decorate


def too_many(request: HttpRequest, error: RateLimited) -> HttpResponse:
    minutes = max(1, -(-error.retry_after // 60))
    message = f"Hay demasiados intentos desde esta conexión. Reintenta en {minutes} min."
    response: HttpResponse
    if wants_json(request):
        response = JsonResponse({"error": "rate_limited", "message": message}, status=429)
    else:
        response = render(
            request,
            "error.html",
            {
                "title": "Espera un momento",
                "message": message,
                "hint": "Vuelve atrás con el navegador para conservar lo que escribiste.",
            },
            status=429,
        )
    response["Retry-After"] = str(error.retry_after)
    return response
