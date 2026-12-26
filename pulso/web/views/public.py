import json
import secrets
import time
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.core import signing
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.templatetags.static import static
from django.utils import timezone
from django.utils.formats import date_format
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from pulso.core import ratelimit
from pulso.core.crypto import group_code
from pulso.core.network import client_origin
from pulso.reports.images import ImageServiceBusy, InvalidImage
from pulso.reports.models import Report, Status
from pulso.reports.photo_store import get_photo_store
from pulso.reports.ports import PhotoStoreError
from pulso.reports.submission import (
    ALIAS_MAX,
    PLACE_MAX,
    STORY_MAX,
    InvalidSubmission,
    parse_submission,
    valid_key,
)
from pulso.reports.use_cases import (
    IdempotencyConflict,
    PhotoConflict,
    attach_photo,
    create_report,
    find_by_key,
)
from pulso.web.http import SeeOther, too_many, wants_json

RECEIPT_SECONDS = 2 * 60 * 60
PHOTO_SALT = "pulso.photo-grant"
CONTROL_FIELDS = {"csrfmiddlewaretoken", "idempotency_key"}


def new_key() -> str:
    return secrets.token_urlsafe(32)


def _form(
    request: HttpRequest,
    *,
    status: int = 200,
    key: str = "",
    values: dict[str, str] | None = None,
    errors: dict[str, str] | None = None,
    conflict: bool = False,
) -> HttpResponse:
    context = {
        "key": key or new_key(),
        "values": values or {},
        "errors": errors or {},
        "conflict": conflict,
        "limits": {"story": STORY_MAX, "alias": ALIAS_MAX, "place": PLACE_MAX},
    }
    return render(request, "public/form.html", context, status=status)


@require_GET
def home(request: HttpRequest) -> HttpResponse:
    return _form(request)


@require_http_methods(["GET", "POST"])
def submit(request: HttpRequest) -> HttpResponse:
    if request.method == "GET":
        return SeeOther("/")
    key = request.POST.get("idempotency_key", "")
    values = {k: str(v) for k, v in request.POST.items() if k not in CONTROL_FIELDS}
    try:
        submission = parse_submission(values)
        if not valid_key(key) or request.FILES:
            raise InvalidSubmission({"form": "El formulario venció. Revisa el texto y reenvía."})
    except InvalidSubmission as error:
        if wants_json(request):
            return JsonResponse({"error": "invalid", "fields": error.errors}, status=422)
        safe_key = key if valid_key(key) else ""
        return _form(request, status=422, key=safe_key, values=values, errors=error.errors)
    try:
        # Reintentar un envío ya recibido no gasta cuota.
        report = find_by_key(submission, key)
        created = False
        if report is None:
            ratelimit.hit("report-origin", client_origin(request), settings.RATE_REPORTS_PER_ORIGIN)
            if not request.session.session_key:
                request.session.create()
            ratelimit.hit(
                "report-session",
                str(request.session.session_key),
                settings.RATE_REPORTS_PER_SESSION,
            )
            result = create_report(submission, key)
            report, created = result.report, result.created
    except ratelimit.RateLimited as error:
        return too_many(request, error)
    except IdempotencyConflict:
        if wants_json(request):
            return JsonResponse({"error": "conflict", "new_key": new_key()}, status=409)
        return _form(request, status=409, values=values, conflict=True)

    grant = _open_receipt(request, report)
    if wants_json(request):
        body = {
            "code": group_code(report.receipt_code),
            "received_at": _local(report),
            "awaiting_review": report.status == Status.NEW,
            "photo_authorization": grant,
        }
        return JsonResponse(body, status=201 if created else 200)
    return SeeOther("/recibo")


def _local(report: Report) -> str:
    return date_format(timezone.localtime(report.created_at), "j \\d\\e F \\d\\e Y, H:i")


def _open_receipt(request: HttpRequest, report: Report) -> str:
    """Vincula recibo y permiso de foto a esta sesión. El código nunca concede lectura."""
    session = request.session
    session["receipt"] = {"id": str(report.id), "until": int(time.time()) + RECEIPT_SECONDS}
    session.setdefault("photo_nonce", secrets.token_urlsafe(16))
    if not request.user.is_authenticated:
        session.set_expiry(RECEIPT_SECONDS)
    return _photo_grant(request, report)


def _photo_open(report: Report) -> bool:
    age = timezone.now() - report.created_at
    return age < timedelta(seconds=settings.PHOTO_GRANT_SECONDS)


def _photo_grant(request: HttpRequest, report: Report) -> str:
    if not _photo_open(report):
        return ""
    payload = {"r": str(report.id), "n": request.session.get("photo_nonce", "")}
    return signing.dumps(payload, salt=PHOTO_SALT)


def _granted_report(request: HttpRequest, token: str) -> Report | None:
    try:
        payload = signing.loads(token, salt=PHOTO_SALT, max_age=settings.PHOTO_GRANT_SECONDS)
    except signing.BadSignature:
        return None
    nonce = request.session.get("photo_nonce")
    if not nonce or not secrets.compare_digest(str(payload.get("n", "")), nonce):
        return None
    report = Report.objects.filter(pk=payload["r"]).first()
    return report if report and _photo_open(report) else None


def _session_report(request: HttpRequest) -> Report | None:
    ticket = request.session.get("receipt")
    if not ticket or ticket["until"] < time.time():
        return None
    return Report.objects.select_related("photo").filter(pk=ticket["id"]).first()


def _receipt_page(
    request: HttpRequest, report: Report, *, photo_error: str = "", status: int = 200
) -> HttpResponse:
    context: dict[str, Any] = {
        "code": group_code(report.receipt_code),
        "received_at": _local(report),
        "awaiting_review": report.status == Status.NEW,
        "has_photo": hasattr(report, "photo"),
        "photo_authorization": _photo_grant(request, report),
        "photo_error": photo_error,
    }
    return render(request, "public/receipt.html", context, status=status)


@require_GET
def receipt(request: HttpRequest) -> HttpResponse:
    report = _session_report(request)
    if report is None:
        return render(
            request,
            "error.html",
            {
                "title": "No hay un recibo disponible aquí",
                "message": "El recibo se muestra durante dos horas y solo en el navegador "
                "que envió el reporte.",
            },
            status=404,
        )
    return _receipt_page(request, report)


@require_POST
def upload_photo(request: HttpRequest) -> HttpResponse:
    report = _granted_report(request, request.POST.get("authorization", ""))

    def failed(status: int, code: str, message: str) -> HttpResponse:
        if wants_json(request):
            return JsonResponse({"error": code, "message": message}, status=status)
        current = report or _session_report(request)
        if current is None:
            return receipt_missing(request)
        return _receipt_page(request, current, photo_error=message, status=status)

    if report is None:
        return failed(
            403, "grant", "Pasaron los 15 minutos para agregar una foto. Tu reporte sigue recibido."
        )
    upload = request.FILES.get("photo")
    try:
        ratelimit.hit("photo-origin", client_origin(request), settings.RATE_PHOTOS_PER_ORIGIN)
        if upload is None or (upload.size or 0) == 0:
            raise InvalidImage("empty")
        if (upload.size or 0) > settings.MAX_PHOTO_BYTES:
            raise InvalidImage("size")
        attach_photo(report.id, upload.read(), get_photo_store())
    except ratelimit.RateLimited as error:
        return too_many(request, error)
    except InvalidImage as error:
        return failed(422, error.code, error.message)
    except PhotoConflict:
        return failed(409, "conflict", "Este reporte ya tiene una foto y solo admite una.")
    except (PhotoStoreError, ImageServiceBusy):
        response = failed(
            503, "unavailable", "No pudimos guardar la foto. Reintenta en unos segundos."
        )
        response["Retry-After"] = "10"
        return response
    if wants_json(request):
        return JsonResponse({"photo": "received"}, status=201)
    return SeeOther("/recibo")


def receipt_missing(request: HttpRequest) -> HttpResponse:
    return render(
        request,
        "error.html",
        {
            "title": "No pudimos agregar la foto",
            "message": "El permiso para agregarla venció. Si ya tenías tu código, "
            "el reporte sigue recibido.",
        },
        status=403,
    )


@require_GET
def privacy(request: HttpRequest) -> HttpResponse:
    return render(request, "public/privacy.html")


@require_GET
def offline(request: HttpRequest) -> HttpResponse:
    response = render(request, "public/offline.html", {"standalone": True})
    response["Cache-Control"] = "no-cache"
    return response


ICONS = [("icon-192.png", "192x192", "any"), ("icon-512.png", "512x512", "any")]
ICONS.append(("icon-maskable-512.png", "512x512", "maskable"))


@require_GET
def manifest(request: HttpRequest) -> HttpResponse:
    body = {
        "id": "/",
        "name": "Pulso Civil",
        "short_name": "Pulso Civil",
        "description": "Envía un reporte ciudadano sin crear una cuenta.",
        "lang": "es",
        "start_url": "/",
        "scope": "/",
        "display": "standalone",
        "background_color": "#FAF8F2",
        "theme_color": "#FAF8F2",
        "icons": [
            {"src": static(f"icons/{name}"), "sizes": sizes, "type": "image/png", "purpose": use}
            for name, sizes, use in ICONS
        ],
    }
    response = HttpResponse(json.dumps(body), content_type="application/manifest+json")
    response["Cache-Control"] = "public, max-age=3600"
    return response


SHELL = (
    "css/pulso.css",
    "js/app.js",
    "fonts/source-sans-3-latin-wght-normal.woff2",
    "icons/icon.svg",
)


@require_GET
def service_worker(request: HttpRequest) -> HttpResponse:
    context = {"assets": json.dumps([static(name) for name in SHELL])}
    response = render(request, "sw.js", context, content_type="text/javascript")
    response["Cache-Control"] = "no-cache"
    return response
