import smtplib
from functools import lru_cache

from django.conf import settings
from django.core.mail import EmailMessage
from django.utils.module_loading import import_string

from .ports import Alert, AlertError, AlertSender


class SmtpAlertSender:
    def send(self, alert: Alert) -> None:
        if not settings.GUARD_EMAIL or not settings.EMAIL_HOST:
            raise AlertError("not_configured")
        prefix = "[DEMO] " if settings.DEMO_MODE else ""
        domain = settings.DEFAULT_FROM_EMAIL.rsplit("@", 1)[-1].strip("> ")
        message = EmailMessage(
            subject=f"{prefix}Pulso Civil: hay un reporte nuevo por revisar",
            body=(
                "Llegó un reporte ciudadano sin verificar.\n\n"
                f"Ábrelo en el panel (pide tu ingreso):\n"
                f"{settings.PUBLIC_BASE_URL}/panel/{alert.report_id}\n\n"
                "Este aviso no incluye datos del caso. Puede llegar repetido.\n"
                "La bandeja del panel es la fuente de verdad.\n"
            ),
            to=[settings.GUARD_EMAIL],
            # Mismo identificador en cada reintento: el cliente de correo agrupa duplicados.
            headers={
                "Message-ID": f"<{alert.event_id}@{domain}>",
                "Auto-Submitted": "auto-generated",
            },
        )
        send_or_raise(message)


def send_or_raise(message: EmailMessage) -> None:
    try:
        accepted = message.send(fail_silently=False)
    except smtplib.SMTPResponseException as error:
        raise AlertError(f"smtp_{error.smtp_code}") from None
    except (smtplib.SMTPException, OSError) as error:
        raise AlertError(type(error).__name__) from None
    if accepted != 1:
        raise AlertError("not_accepted")


@lru_cache(maxsize=1)
def get_alert_sender() -> AlertSender:
    sender: AlertSender = import_string(settings.ALERT_SENDER)()
    return sender
