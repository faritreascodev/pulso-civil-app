import sys
from typing import Any

from django.db import InterfaceError, OperationalError
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.template.loader import render_to_string

from pulso.web.http import wants_json


def _error(
    request: HttpRequest, status: int, code: str, title: str, message: str, hint: str = ""
) -> HttpResponse:
    if wants_json(request):
        return JsonResponse({"error": code, "message": message}, status=status)
    context = {"title": title, "message": message, "hint": hint}
    return render(request, "error.html", context, status=status)


def bad_request(request: HttpRequest, exception: Any = None) -> HttpResponse:
    return _error(
        request, 400, "bad_request", "No entendimos la solicitud", "Recarga la página e inténtalo."
    )


def forbidden(request: HttpRequest, exception: Any = None) -> HttpResponse:
    return _error(
        request,
        403,
        "forbidden",
        "No tienes permiso",
        "Tu cuenta no puede hacer esto. Si lo necesitas, habla con quien supervisa.",
    )


def csrf_failure(request: HttpRequest, reason: str = "") -> HttpResponse:
    return _error(
        request,
        403,
        "csrf",
        "No pudimos comprobar el formulario",
        "No se envió nada. El formulario venció o el navegador bloquea las cookies.",
        "Vuelve atrás, copia lo que escribiste, recarga la página y envíalo otra vez.",
    )


def not_found(request: HttpRequest, exception: Any = None) -> HttpResponse:
    return _error(
        request, 404, "not_found", "Esta página no existe", "Revisa el enlace o vuelve al inicio."
    )


def payload_too_large(request: HttpRequest) -> HttpResponse:
    message = "El archivo supera los 8 MB. Elige una foto más pequeña."
    if wants_json(request):
        return JsonResponse({"error": "too_large", "message": message}, status=413)
    html = render_to_string(
        "error_static.html", {"title": "Archivo muy grande", "message": message}
    )
    return HttpResponse(html, status=413)


def server_error(request: HttpRequest) -> HttpResponse:
    """Nunca afirma éxito. Si falla la base responde 503 para que el cliente reintente."""
    unavailable = isinstance(sys.exc_info()[1], OperationalError | InterfaceError)
    status = 503 if unavailable else 500
    message = "No pudimos confirmar la operación. Reintenta en unos segundos."
    response: HttpResponse
    if wants_json(request):
        response = JsonResponse({"error": "unavailable", "message": message}, status=status)
    else:
        # Plantilla sin contexto de sesión: la base puede estar caída.
        html = render_to_string(
            "error_static.html", {"title": "Servicio interrumpido", "message": message}
        )
        response = HttpResponse(html, status=status)
    if unavailable:
        response["Retry-After"] = "10"
    return response
