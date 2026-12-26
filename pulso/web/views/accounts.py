import time
import uuid
from typing import Any

import segno
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login, logout
from django.core.exceptions import ValidationError
from django.core.mail import EmailMessage
from django.core.validators import validate_email
from django.http import Http404, HttpRequest, HttpResponse, HttpResponseBadRequest
from django.shortcuts import render
from django.urls import reverse
from django.utils.http import url_has_allowed_host_and_scheme
from django.utils.safestring import mark_safe
from django.views.decorators.http import require_http_methods, require_POST
from django_otp import login as otp_login

from pulso.accounts import use_cases
from pulso.accounts.models import User
from pulso.accounts.use_cases import AccountError, Roles
from pulso.core import ratelimit
from pulso.core.crypto import group_code
from pulso.core.network import client_origin
from pulso.notifications.ports import AlertError
from pulso.notifications.senders import send_or_raise
from pulso.review.history import Action, record
from pulso.web.http import SeeOther, current_user, staff_only, too_many

BACKEND = "django.contrib.auth.backends.ModelBackend"
PENDING_SECONDS = 10 * 60
ENROLL_SECONDS = 30 * 60
account_admins_only = staff_only(lambda user: user.is_account_admin)


def _landing(user: User) -> str:
    return reverse("panel") if user.can_view_cases else reverse("accounts")


def _safe_next(request: HttpRequest, target: str) -> str:
    safe = url_has_allowed_host_and_scheme(
        target, allowed_hosts={request.get_host()}, require_https=request.is_secure()
    )
    return target if safe else ""


def _limit(request: HttpRequest, account: str) -> None:
    ratelimit.hit("login-origin", client_origin(request), settings.RATE_LOGIN_PER_ORIGIN)
    ratelimit.hit("login-account", account.strip().lower(), settings.RATE_LOGIN_PER_ACCOUNT)


@require_http_methods(["GET", "POST"])
def login_view(request: HttpRequest) -> HttpResponse:
    """Primer factor. Aún no abre sesión: solo recuerda a quién falta verificar."""
    target = _safe_next(request, request.POST.get("next") or request.GET.get("next", ""))
    context: dict[str, Any] = {"next": target}
    if request.method == "GET":
        return render(request, "accounts/login.html", context)
    email = request.POST.get("email", "")
    try:
        _limit(request, email)
    except ratelimit.RateLimited as error:
        return too_many(request, error)
    user = use_cases.verify_password(email, request.POST.get("password", ""))
    if user is None:
        context |= {"email": email, "error": "El correo o la contraseña no coinciden."}
        return render(request, "accounts/login.html", context, status=422)
    if not use_cases.has_second_factor(user):
        context |= {
            "email": email,
            "error": "Falta tu segundo factor. Pide un código nuevo a quien administra cuentas.",
        }
        return render(request, "accounts/login.html", context, status=422)
    request.session.flush()
    request.session["mfa_pending"] = {
        "user": str(user.pk),
        "at": int(time.time()),
        "next": target,
    }
    return SeeOther(reverse("verify"))


def _pending_user(request: HttpRequest, name: str, seconds: int) -> User | None:
    pending = request.session.get(name)
    if not pending or time.time() - pending["at"] > seconds:
        return None
    return User.objects.filter(pk=pending["user"], is_active=True).first()


def _open_session(request: HttpRequest, user: User, device: Any) -> None:
    request.session.flush()
    login(request, user, backend=BACKEND)
    otp_login(request, device)
    request.session["login_at"] = request.session["last_seen"] = int(time.time())
    record(Action.LOGIN, actor=user, subject=user)


@require_http_methods(["GET", "POST"])
def verify(request: HttpRequest) -> HttpResponse:
    user = _pending_user(request, "mfa_pending", PENDING_SECONDS)
    if user is None:
        messages.warning(request, "Ingresa otra vez: pasó demasiado tiempo.")
        return SeeOther(reverse("login"))
    if request.method == "GET":
        return render(request, "accounts/verify.html")
    try:
        _limit(request, f"mfa:{user.pk}")
    except ratelimit.RateLimited as error:
        return too_many(request, error)
    device = use_cases.match_second_factor(user, request.POST.get("token", ""))
    if device is None:
        context = {"error": "Ese código no es válido o ya se usó. Espera al siguiente."}
        return render(request, "accounts/verify.html", context, status=422)
    target = request.session["mfa_pending"].get("next")
    _open_session(request, user, device)
    return SeeOther(target or _landing(user))


@require_POST
def logout_view(request: HttpRequest) -> HttpResponse:
    if request.user.is_authenticated:
        record(Action.LOGOUT, actor=current_user(request), subject=current_user(request))
    logout(request)
    messages.success(request, "Cerraste tu sesión.")
    response = SeeOther(reverse("login"))
    response["Clear-Site-Data"] = '"cache"'
    return response


@require_http_methods(["GET", "POST"])
def activate(request: HttpRequest) -> HttpResponse:
    if request.method == "GET":
        return render(request, "accounts/activate.html")
    email, code = request.POST.get("email", ""), request.POST.get("code", "")
    password = request.POST.get("password", "")
    try:
        _limit(request, f"activate:{email}")
    except ratelimit.RateLimited as error:
        return too_many(request, error)
    errors: dict[str, Any] = {}
    user = use_cases.check_activation(email, code)
    if user is None:
        errors["code"] = ["El correo y el código no coinciden, o el código venció."]
    elif password != request.POST.get("password_again", ""):
        errors["password_again"] = ["Las contraseñas no son iguales."]
    else:
        try:
            use_cases.complete_activation(str(user.pk), code, password)
        except ValidationError as error:
            errors["password"] = error.messages
        except AccountError as error:
            errors["code"] = [str(error)]
    if errors or user is None:
        context = {"errors": errors, "email": email, "code": code}
        return render(request, "accounts/activate.html", context, status=422)
    request.session.flush()
    request.session["enroll"] = {"user": str(user.pk), "at": int(time.time())}
    return SeeOther(reverse("activate_mfa"))


@require_http_methods(["GET", "POST"])
def activate_mfa(request: HttpRequest) -> HttpResponse:
    user = _pending_user(request, "enroll", ENROLL_SECONDS)
    if user is None or use_cases.has_second_factor(user):
        messages.warning(request, "Ese paso ya terminó o venció. Ingresa con tu cuenta.")
        return SeeOther(reverse("login"))
    error = ""
    if request.method == "POST":
        try:
            _limit(request, f"enroll:{user.pk}")
        except ratelimit.RateLimited as limited:
            return too_many(request, limited)
        codes = use_cases.confirm_totp(user, request.POST.get("token", "").replace(" ", ""))
        if codes is not None:
            device = user.totpdevice_set.get(confirmed=True)  # type: ignore[attr-defined]
            _open_session(request, user, device)
            context = {"codes": [group_code(c) for c in codes], "landing": _landing(user)}
            return render(request, "accounts/recovery_codes.html", context)
        error = "Ese código no coincide. Revisa la hora del teléfono y prueba con el siguiente."
    device = use_cases.pending_totp(user)
    qr = segno.make(device.config_url, error="m").svg_inline(
        scale=5, border=2, dark="#112D35", light="#FFFFFF", omitsize=True
    )
    secret = device.config_url.split("secret=")[1].split("&")[0]
    context = {
        "qr": mark_safe(qr),  # noqa: S308 - SVG generado aquí, sin datos externos
        "secret": group_code(secret),
        "error": error,
    }
    return render(request, "accounts/mfa_setup.html", context, status=422 if error else 200)


@account_admins_only
def account_list(request: HttpRequest) -> HttpResponse:
    return render(request, "accounts/list.html", {"people": User.objects.order_by("full_name")})


def _roles(request: HttpRequest) -> Roles:
    chosen = set(request.POST.getlist("roles"))
    return Roles(
        operator="operator" in chosen,
        supervisor="supervisor" in chosen,
        account_admin="account_admin" in chosen,
    )


def _notify_access(user: User) -> bool:
    """Avisa por correo sin el código: ese viaja por otro canal, en mano de quien administra."""
    message = EmailMessage(
        subject="Pulso Civil: activa tu acceso",
        body=(
            "Hay una cuenta de Pulso Civil a tu nombre, lista para activar.\n\n"
            f"1. Pide tu código a la persona que administra cuentas.\n"
            f"2. Actívala en {settings.PUBLIC_BASE_URL}{reverse('activate')}\n\n"
            "El código vence en 48 horas. Si no esperabas este correo, ignóralo.\n"
        ),
        to=[user.email],
    )
    try:
        send_or_raise(message)
    except AlertError:
        return False
    return True


def _code_page(request: HttpRequest, user: User, code: str) -> HttpResponse:
    context = {"person": user, "code": group_code(code), "mail_sent": _notify_access(user)}
    return render(request, "accounts/code.html", context)


@require_http_methods(["GET", "POST"])
@account_admins_only
def account_invite(request: HttpRequest) -> HttpResponse:
    if request.method == "GET":
        return render(request, "accounts/invite.html")
    email, name = request.POST.get("email", "").strip(), request.POST.get("full_name", "").strip()
    try:
        if not 0 < len(name) <= 120:
            raise AccountError("Escribe el nombre de la persona.")
        try:
            validate_email(email)
        except ValidationError:
            raise AccountError("Escribe un correo válido, como nombre@organismo.org.") from None
        user, code = use_cases.invite(current_user(request), email, name, _roles(request))
    except AccountError as error:
        context = {
            "error": str(error),
            "email": email,
            "full_name": name,
            "roles": request.POST.getlist("roles"),
        }
        return render(request, "accounts/invite.html", context, status=422)
    return _code_page(request, user, code)


@require_http_methods(["GET", "POST"])
@account_admins_only
def account_detail(request: HttpRequest, user_id: uuid.UUID) -> HttpResponse:
    person = User.objects.filter(pk=user_id).first()
    if person is None:
        raise Http404
    actor = current_user(request)
    if request.method == "GET":
        return render(request, "accounts/detail.html", {"person": person})
    try:
        match request.POST.get("action"):
            case "roles":
                use_cases.change_roles(actor, person, _roles(request))
                done = "Roles guardados. Se cerraron las sesiones de esa persona."
            case "disable":
                use_cases.set_active(actor, person, False)
                done = "Cuenta desactivada y sesiones cerradas."
            case "enable":
                use_cases.set_active(actor, person, True)
                done = "Cuenta reactivada."
            case "reset":
                return _code_page(request, person, use_cases.reset_access(actor, person))
            case _:
                return HttpResponseBadRequest("Acción no reconocida")
    except AccountError as error:
        context = {"person": person, "error": str(error)}
        return render(request, "accounts/detail.html", context, status=422)
    messages.success(request, done)
    return SeeOther(reverse("account_detail", args=[person.pk]))
