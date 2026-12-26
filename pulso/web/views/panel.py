import uuid
from datetime import datetime
from typing import Any
from urllib.parse import urlencode

from django.contrib import messages
from django.http import Http404, HttpRequest, HttpResponse, HttpResponseBadRequest, JsonResponse
from django.shortcuts import render
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.http import require_GET, require_POST

from pulso.accounts.models import User
from pulso.notifications import outbox
from pulso.notifications.health import queue_health
from pulso.notifications.models import DeliveryStatus, OutboxEvent
from pulso.reports.models import Priority, Report, Status
from pulso.reports.photo_store import get_photo_store
from pulso.reports.ports import PhotoStoreError
from pulso.review import queries, use_cases
from pulso.review import transitions as rules
from pulso.review.actions import READ_ACTIONS
from pulso.review.models import ReferralChannel
from pulso.review.referral import (
    SUMMARY_MAX,
    InvalidReferral,
    ReferralInput,
    draft_summary,
    possible_personal_data,
)
from pulso.web.http import SeeOther, current_user, staff_only, wants_json

CLOSE_LABELS = {
    "duplicate": "Duplicado de otro reporte",
    "insufficient": "Información insuficiente",
    "discarded": "Descartado tras la revisión",
    "referral_done": "Seguimiento de la derivación concluido",
}
REOPEN_LABELS = {
    "new_information": "Llegó información nueva",
    "closed_by_mistake": "Se cerró por error",
    "quality_review": "Revisión de calidad",
}
REASON_LABELS = {
    **CLOSE_LABELS,
    **REOPEN_LABELS,
    **dict(Priority.choices),
    **dict(ReferralChannel.choices),
}
cases_only = staff_only(lambda user: user.can_view_cases)
supervisors_only = staff_only(lambda user: user.is_supervisor)


def _tray_context(request: HttpRequest, user: User) -> dict[str, Any]:
    filters = queries.TrayFilters.parse(request.GET.dict())
    cursor = request.GET.get("cursor", "")
    page = queries.tray(filters, user.pk, cursor)
    params = filters.params()
    here = {**params, **({"cursor": cursor} if cursor else {})}
    return {
        "filters": filters,
        "page": page,
        "query": urlencode(here),
        "first_page_url": "?" + urlencode(params),
        "next_url": "?" + urlencode({**params, "cursor": page.next_cursor}),
        "has_cursor": bool(cursor),
        "activity": queries.activity(),
        "oldest": queries.oldest_unreviewed(),
        "synced_at": timezone.localtime(),
        "status_options": queries.STATUS_FILTERS,
        "priority_options": queries.PRIORITY_FILTERS,
        "location_options": queries.LOCATION_FILTERS,
        "age_options": queries.AGE_FILTERS,
        "queue": queue_health(),
    }


@require_GET
@cases_only
def tray_view(request: HttpRequest) -> HttpResponse:
    return render(request, "panel/tray.html", _tray_context(request, current_user(request)))


@require_GET
@cases_only
def changes(request: HttpRequest) -> HttpResponse:
    since = parse_datetime(request.GET.get("since", "").replace(" ", "+"))
    if since is None or since.tzinfo is None:
        return JsonResponse({"error": "since"}, status=400)
    now = queries.activity(since)
    return JsonResponse(
        {
            "received": now.received,
            "changed": now.changed,
            "synced_at": timezone.localtime().strftime("%H:%M:%S"),
        }
    )


def _get_report(report_id: uuid.UUID) -> Report:
    report = Report.objects.select_related("assignee", "photo").filter(pk=report_id).first()
    if report is None:
        raise Http404
    return report


def _detail(
    request: HttpRequest, report: Report, *, status: int = 200, conflict: str = ""
) -> HttpResponse:
    user = current_user(request)
    actor, state = use_cases.actor_for(user), use_cases.state_of(report)
    owner = report.assignee_id == user.pk
    history = list(report.history.select_related("actor", "subject"))
    for event in history:
        event.reason_label = REASON_LABELS.get(event.reason, "")  # type: ignore[attr-defined]
    can_reassign = user.is_supervisor and report.status != Status.CLOSED
    context = _tray_context(request, user) | {
        "report": report,
        "conflict": conflict,
        "is_owner": owner,
        "can_take": report.assignee_id is None and report.status in {"new", "in_review"},
        "can_work": owner and report.status == Status.IN_REVIEW,
        "has_photo": hasattr(report, "photo"),
        "can_view_photo": rules.can_view_photo(actor, state),
        "priorities": [c for c in Priority.choices if c[0] != Priority.UNSET],
        "close_reasons": [
            (r.value, CLOSE_LABELS[r.value])
            for r in rules.CloseReason
            if owner and r in rules.CLOSE_REASONS.get(report.status, frozenset())
        ],
        "reopen_reasons": REOPEN_LABELS.items()
        if user.is_supervisor and report.status == Status.CLOSED
        else [],
        "assignees": User.objects.filter(is_active=True)
        .filter(use_cases.CASE_HANDLERS)
        .exclude(cases=report)
        if can_reassign
        else [],
        "history": [e for e in history if e.action not in READ_ACTIONS],
        "views": [e for e in history if e.action in READ_ACTIONS],
        "referrals": report.referrals.select_related("created_by"),
    }
    return render(request, "panel/detail.html", context, status=status)


@require_GET
@cases_only
def detail(request: HttpRequest, report_id: uuid.UUID) -> HttpResponse:
    report = _get_report(report_id)
    use_cases.record_view(current_user(request), report)
    return _detail(request, report)


def _case_url(request: HttpRequest, report_id: uuid.UUID) -> str:
    filters = queries.TrayFilters.parse(request.GET.dict()).params()
    if cursor := request.GET.get("cursor"):
        filters["cursor"] = cursor
    return reverse("case", args=[report_id]) + (f"?{urlencode(filters)}" if filters else "")


DONE = {
    "take": "Tomaste el caso. Ahora evalúa su prioridad.",
    "prioritize": "Prioridad guardada.",
    "refer": "Derivación registrada. No implica que el organismo la haya aceptado.",
    "close": "Caso cerrado.",
    "reopen": "Caso reabierto y disponible para tomar.",
    "reassign": "Responsable actualizado.",
}


@require_POST
@cases_only
def act(request: HttpRequest, report_id: uuid.UUID) -> HttpResponse:
    user, data = current_user(request), request.POST
    action = data.get("action", "")
    if action not in DONE or not data.get("version", "").isdigit():
        return HttpResponseBadRequest("Acción no reconocida")
    version = int(data["version"])
    referral = _parse_referral(data) if action == "refer" else None
    try:
        match action:
            case "take":
                use_cases.take(user, report_id, version)
            case "prioritize":
                use_cases.prioritize(user, report_id, version, data.get("priority", ""))
            case "close":
                use_cases.close(user, report_id, version, data.get("reason", ""))
            case "reopen":
                use_cases.reopen(user, report_id, version, data.get("reason", ""))
            case "reassign":
                try:
                    assignee = uuid.UUID(data.get("assignee", ""))
                except ValueError:
                    raise rules.TransitionDenied from None
                use_cases.reassign(user, report_id, version, assignee)
            case "refer" if referral:
                use_cases.refer(user, report_id, version, referral)
    except use_cases.CaseNotFound:
        raise Http404 from None
    except rules.PermissionDenied:
        return _refused(request, report_id, 403, "Solo quien lleva el caso puede hacer esto.")
    except InvalidReferral as error:
        return _refer_page(request, _get_report(report_id), referral, error.errors, status=422)
    except use_cases.StaleVersion:
        message = "Otra persona se adelantó y cambió este caso. Ya ves la versión actual."
        report = _get_report(report_id)
        if referral and _may_refer(user, report):
            note = "El caso cambió mientras escribías. Conservamos tu texto: revísalo y reenvía."
            return _refer_page(request, report, referral, {"form": note}, status=409)
        return _refused(request, report_id, 409, message)
    except rules.TransitionDenied:
        message = "El estado actual del caso no permite esa acción."
        return _refused(request, report_id, 409, message)
    if wants_json(request):
        return JsonResponse({"ok": True})
    messages.success(request, DONE[action])
    return SeeOther(_case_url(request, report_id))


def _refused(request: HttpRequest, report_id: uuid.UUID, status: int, message: str) -> HttpResponse:
    if wants_json(request):
        return JsonResponse({"error": "refused", "message": message}, status=status)
    return _detail(request, _get_report(report_id), status=status, conflict=message)


def _may_refer(user: User, report: Report) -> bool:
    return report.assignee_id == user.pk and report.status == Status.IN_REVIEW


def _parse_referral(data: Any) -> ReferralInput:
    moment: datetime | None = None
    try:
        moment = parse_datetime(data.get("communicated_at", ""))
    except ValueError:
        moment = None
    if moment and timezone.is_naive(moment):
        moment = timezone.make_aware(moment)
    return ReferralInput(
        summary=data.get("summary", "").replace("\r\n", "\n").strip(),
        entity=data.get("entity", "").strip(),
        channel=data.get("channel", ""),
        reference=data.get("reference", "").strip(),
        communicated_at=moment,
        confirmed=data.get("confirmed") == "1",
    )


def _refer_page(
    request: HttpRequest,
    report: Report,
    data: ReferralInput | None,
    errors: dict[str, str],
    status: int = 200,
) -> HttpResponse:
    summary = data.summary if data else draft_summary(report)
    context = {
        "report": report,
        "query": urlencode(queries.TrayFilters.parse(request.GET.dict()).params()),
        "summary": summary,
        "summary_max": SUMMARY_MAX,
        "warnings": possible_personal_data(summary, report.alias),
        "data": data,
        "errors": errors,
        "channels": ReferralChannel.choices,
        "now": timezone.localtime().strftime("%Y-%m-%dT%H:%M"),
        "moment": timezone.localtime(data.communicated_at).strftime("%Y-%m-%dT%H:%M")
        if data and data.communicated_at
        else "",
    }
    return render(request, "panel/refer.html", context, status=status)


@require_GET
@cases_only
def refer_view(request: HttpRequest, report_id: uuid.UUID) -> HttpResponse:
    report = _get_report(report_id)
    user = current_user(request)
    if not _may_refer(user, report):
        message = "Para derivar, el caso debe estar en revisión y a tu cargo."
        return _detail(request, report, status=409, conflict=message)
    use_cases.record_view(user, report)
    return _refer_page(request, report, None, {})


@require_GET
@cases_only
def photo(request: HttpRequest, report_id: uuid.UUID) -> HttpResponse:
    report = _get_report(report_id)
    if not hasattr(report, "photo"):
        raise Http404
    try:
        use_cases.authorize_photo(current_user(request), report)
        data = get_photo_store().get(report.photo.object_key)
    except rules.PermissionDenied:
        return _refused(request, report_id, 403, "La foto solo la ve quien lleva el caso.")
    except PhotoStoreError:
        response = HttpResponse("La foto no está disponible ahora.", status=503)
        response["Retry-After"] = "10"
        return response
    response = HttpResponse(data, content_type="image/jpeg")
    response["Content-Disposition"] = 'inline; filename="foto.jpg"'
    return response


@require_GET
@supervisors_only
def alerts(request: HttpRequest) -> HttpResponse:
    context = {
        "queue": queue_health(),
        "failed": OutboxEvent.objects.filter(status=DeliveryStatus.FAILED).select_related("report")[
            :100
        ],
        "waiting": OutboxEvent.objects.filter(
            status__in=[DeliveryStatus.PENDING, DeliveryStatus.LEASED]
        )
        .select_related("report")
        .order_by("created_at")[:100],
    }
    return render(request, "panel/alerts.html", context)


@require_POST
@supervisors_only
def retry_alert(request: HttpRequest, event_id: uuid.UUID) -> HttpResponse:
    if outbox.retry_failed(current_user(request), event_id):
        messages.success(request, "El aviso volvió a la cola. Saldrá en unos segundos.")
    else:
        messages.warning(request, "Ese aviso ya no estaba en fallos.")
    return SeeOther(reverse("alerts"))
