"""Datos ficticios. Solo se pueden usar en desarrollo o pruebas."""

import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice

from pulso.accounts.models import User
from pulso.reports.models import Report
from pulso.reports.submission import parse_submission
from pulso.reports.use_cases import create_report
from pulso.review import use_cases as review

DEMO_PASSWORD = "guardia-ficticia-local"  # noqa: S105 - solo existe en desarrollo
PEOPLE = [
    ("operacion@example.test", "Alex Prueba", {"is_operator": True}),
    ("operacion2@example.test", "Noa Ensayo", {"is_operator": True}),
    ("supervision@example.test", "Sam Ejemplo", {"is_operator": True, "is_supervisor": True}),
    ("cuentas@example.test", "Ariel Muestra", {"is_account_admin": True}),
]
STORIES: list[tuple[int, dict[str, str], str]] = [
    (
        3,
        {
            "story": "Se derrumbó una pared y hay personas atrapadas.",
            "place": "Calle Inventada 12, frente al mercado",
        },
        "",
    ),
    (
        9,
        {
            "story": "Hay un poste caído y los cables hacen chispas. La calle sigue abierta.",
            "place": "Avenida Ficticia y Pasaje 3",
            "latitude": "-0.18065",
            "longitude": "-78.46784",
            "accuracy": "18",
        },
        "",
    ),
    (
        26,
        {"story": "El agua entra a las casas. Un vecino en silla de ruedas no puede salir."},
        "",
    ),
    (
        48,
        {
            "story": "Olor fuerte a gas en todo el edificio desde hace una hora.",
            "place": "Conjunto Los Ejemplos, bloque B",
            "alias": "Vecina del 4",
        },
        "high",
    ),
    (
        95,
        {"story": "Árbol caído, solo pasa un carril.", "place": "Entrada al Parque de Muestra"},
        "normal",
    ),
    (
        60 * 30,
        {"story": "Alcantarilla sin tapa junto a la escuela.", "place": "Escuela Imaginaria"},
        "closed",
    ),
]


def ensure_demo_allowed() -> None:
    if settings.IS_PRODUCTION:
        raise RuntimeError("Los datos de demostración no existen en producción.")


def create_people() -> dict[str, User]:
    ensure_demo_allowed()
    people = {}
    for email, name, roles in PEOPLE:
        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(email, DEMO_PASSWORD, full_name=name, **roles)
            TOTPDevice.objects.create(
                user=user, name="principal", confirmed=True, key=secrets.token_hex(20)
            )
        people[email] = user
    return people


def create_cases(operator: User) -> int:
    ensure_demo_allowed()
    if Report.objects.exists():
        return 0
    for minutes, data, state in STORIES:
        report = create_report(parse_submission(data), secrets.token_urlsafe(32)).report
        Report.objects.filter(pk=report.pk).update(
            created_at=timezone.now() - timedelta(minutes=minutes)
        )
        if state:
            review.take(operator, report.pk, 1)
            if state == "closed":
                review.close(operator, report.pk, 2, "duplicate")
            else:
                review.prioritize(operator, report.pk, 2, state)
    return len(STORIES)
