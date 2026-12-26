"""Casos de uso de identidad: invitación, activación, segundo factor, roles y recuperación."""

from dataclasses import dataclass
from datetime import timedelta

from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.contrib.sessions.models import Session
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django_otp.plugins.otp_static.models import StaticDevice, StaticToken
from django_otp.plugins.otp_totp.models import TOTPDevice

from pulso.core.crypto import fingerprint, normalize_code, random_code
from pulso.review.history import Action, record

from .models import ActivationCode, User

ACTIVATION_HOURS = 48
RECOVERY_CODES = 10


class AccountError(Exception):
    """Mensaje apto para mostrar a quien administra o activa una cuenta."""


@dataclass(frozen=True)
class Roles:
    operator: bool = False
    supervisor: bool = False
    account_admin: bool = False

    def __post_init__(self) -> None:
        if not (self.operator or self.supervisor or self.account_admin):
            raise AccountError("Elige al menos un rol.")

    def apply(self, user: User) -> None:
        user.is_operator = self.operator
        user.is_supervisor = self.supervisor
        user.is_account_admin = self.account_admin

    def label(self) -> str:
        names = [n for n in ("operator", "supervisor", "account_admin") if getattr(self, n)]
        return ",".join(names)


def _issue_code(user: User) -> str:
    code = random_code(12)
    ActivationCode.objects.update_or_create(
        user=user,
        defaults={
            "code_hash": fingerprint("activation", code),
            "expires_at": timezone.now() + timedelta(hours=ACTIVATION_HOURS),
        },
    )
    return code


@transaction.atomic
def invite(actor: User | None, email: str, full_name: str, roles: Roles) -> tuple[User, str]:
    email = email.strip().lower()
    if User.objects.filter(email=email).exists():
        raise AccountError("Ya existe una cuenta con ese correo.")
    user = User(email=email, full_name=full_name.strip())
    roles.apply(user)
    user.set_unusable_password()
    user.save()
    record(Action.ACCOUNT_INVITED, actor=actor, subject=user, reason=roles.label())
    return user, _issue_code(user)


def check_activation(email: str, code: str) -> User | None:
    entry = (
        ActivationCode.objects.select_related("user")
        .filter(user__email=email.strip().lower(), user__is_active=True)
        .first()
    )
    digest = fingerprint("activation", normalize_code(code))
    if entry is None:
        constant_time_compare(digest, digest)
        return None
    valid = constant_time_compare(entry.code_hash, digest)
    return entry.user if valid and entry.expires_at > timezone.now() else None


@transaction.atomic
def complete_activation(user_id: str, code: str, password: str) -> User:
    """Consume el código y fija la contraseña. El segundo factor se configura después."""
    entry = (
        ActivationCode.objects.select_for_update()
        .select_related("user")
        .filter(user_id=user_id, user__is_active=True)
        .first()
    )
    digest = fingerprint("activation", normalize_code(code))
    if (
        entry is None
        or entry.expires_at <= timezone.now()
        or not constant_time_compare(entry.code_hash, digest)
    ):
        raise AccountError("El código ya no es válido. Pide uno nuevo a quien administra cuentas.")
    user = entry.user
    validate_password(password, user)
    user.set_password(password)
    user.save(update_fields=["password"])
    _drop_devices(user)
    entry.delete()
    record(Action.ACCOUNT_ACTIVATED, actor=user, subject=user)
    return user


def pending_totp(user: User) -> TOTPDevice:
    device = TOTPDevice.objects.filter(user=user, confirmed=False).first()
    return device or TOTPDevice.objects.create(user=user, name="principal", confirmed=False)


@transaction.atomic
def confirm_totp(user: User, token: str) -> list[str] | None:
    """Confirma la aplicación de códigos y entrega los códigos de respaldo una sola vez."""
    if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
        return None
    device = pending_totp(user)
    if not device.verify_token(token):
        return None
    device.confirmed = True
    device.save()
    record(Action.MFA_ENABLED, actor=user, subject=user)
    return new_recovery_codes(user)


@transaction.atomic
def new_recovery_codes(user: User) -> list[str]:
    StaticDevice.objects.filter(user=user).delete()
    device = StaticDevice.objects.create(user=user, name="respaldo")
    codes = [random_code(5).lower() for _ in range(RECOVERY_CODES)]
    # django-otp compara el valor guardado; se guarda el HMAC y se transforma lo que se escribe.
    StaticToken.objects.bulk_create(
        [StaticToken(device=device, token=recovery_digest(code)) for code in codes]
    )
    return codes


def recovery_digest(code: str) -> str:
    return fingerprint("recovery", normalize_code(code))[:16]


def _drop_devices(user: User) -> None:
    TOTPDevice.objects.filter(user=user).delete()
    StaticDevice.objects.filter(user=user).delete()


def end_sessions(user: User) -> None:
    """Cierra las sesiones abiertas de una persona. La plantilla del piloto es pequeña."""
    for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator():
        if session.get_decoded().get("_auth_user_id") == str(user.pk):
            session.delete()


def _guard_last_admin(user: User) -> None:
    # El bloqueo serializa dos bajas simultáneas de administradores distintos.
    others = User.objects.select_for_update().filter(is_account_admin=True, is_active=True)
    if user.is_account_admin and user.is_active and not [u for u in others if u.pk != user.pk]:
        raise AccountError("Debe quedar al menos una persona que administre cuentas.")


@transaction.atomic
def change_roles(actor: User, user: User, roles: Roles) -> None:
    user = User.objects.select_for_update().get(pk=user.pk)
    if actor.pk == user.pk:
        raise AccountError("Otra persona administradora debe cambiar tus roles.")
    if not roles.account_admin:
        _guard_last_admin(user)
    roles.apply(user)
    user.save(update_fields=["is_operator", "is_supervisor", "is_account_admin"])
    end_sessions(user)
    record(Action.ACCOUNT_ROLES, actor=actor, subject=user, reason=roles.label())


@transaction.atomic
def set_active(actor: User, user: User, active: bool) -> None:
    user = User.objects.select_for_update().get(pk=user.pk)
    if actor.pk == user.pk:
        raise AccountError("No puedes desactivar tu propia cuenta.")
    if not active:
        _guard_last_admin(user)
    user.is_active = active
    user.save(update_fields=["is_active"])
    end_sessions(user)
    action = Action.ACCOUNT_ENABLED if active else Action.ACCOUNT_DISABLED
    record(action, actor=actor, subject=user)


@transaction.atomic
def reset_access(actor: User | None, user: User) -> str:
    """Recuperación controlada: invalida contraseña, segundo factor y sesiones."""
    if actor is not None and actor.pk == user.pk:
        raise AccountError("Otra persona administradora debe restablecer tu acceso.")
    user = User.objects.select_for_update().get(pk=user.pk)
    user.set_unusable_password()
    user.save(update_fields=["password"])
    _drop_devices(user)
    end_sessions(user)
    record(Action.ACCOUNT_RESET, actor=actor, subject=user)
    return _issue_code(user)


def verify_password(email: str, password: str) -> User | None:
    user = User.objects.filter(email=email.strip().lower(), is_active=True).first()
    if user is None:
        make_password(password)  # Mismo costo exista o no la cuenta.
        return None
    if not check_password(password, user.password):
        return None
    return user


def has_second_factor(user: User) -> bool:
    return TOTPDevice.objects.filter(user=user, confirmed=True).exists()


def match_second_factor(user: User, raw: str) -> TOTPDevice | StaticDevice | None:
    """Acepta el código de seis dígitos o un código de respaldo, que se consume."""
    raw = raw.replace(" ", "")
    if raw.isdigit() and len(raw) == 6:
        candidates, token = TOTPDevice.objects.filter(user=user, confirmed=True), raw
    else:
        candidates, token = StaticDevice.objects.filter(user=user), recovery_digest(raw)
    with transaction.atomic():
        for device in candidates.select_for_update():
            allowed, _ = device.verify_is_allowed()
            if allowed and device.verify_token(token):
                return device
    return None
