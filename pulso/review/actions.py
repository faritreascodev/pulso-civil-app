from django.db import models


class Action(models.TextChoices):
    RECEIVED = "received", "Reporte recibido"
    PHOTO_ATTACHED = "photo_attached", "Foto recibida"
    VIEWED = "viewed", "Detalle consultado"
    PHOTO_VIEWED = "photo_viewed", "Foto consultada"
    TAKEN = "taken", "Caso tomado"
    ASSIGNED = "assigned", "Responsable cambiado"
    PRIORITIZED = "prioritized", "Prioridad evaluada"
    REFERRED = "referred", "Derivación registrada"
    CLOSED = "closed", "Caso cerrado"
    REOPENED = "reopened", "Caso reabierto"
    ALERT_RETRIED = "alert_retried", "Aviso reintentado"
    LOGIN = "login", "Inicio de sesión"
    LOGOUT = "logout", "Cierre de sesión"
    MFA_ENABLED = "mfa_enabled", "Segundo factor configurado"
    ACCOUNT_INVITED = "account_invited", "Cuenta invitada"
    ACCOUNT_ACTIVATED = "account_activated", "Cuenta activada"
    ACCOUNT_ROLES = "account_roles", "Roles cambiados"
    ACCOUNT_DISABLED = "account_disabled", "Cuenta desactivada"
    ACCOUNT_ENABLED = "account_enabled", "Cuenta reactivada"
    ACCOUNT_RESET = "account_reset", "Acceso restablecido"


READ_ACTIONS = frozenset({Action.VIEWED, Action.PHOTO_VIEWED})
CASE_CHANGES = frozenset(
    {
        Action.PHOTO_ATTACHED,
        Action.TAKEN,
        Action.ASSIGNED,
        Action.PRIORITIZED,
        Action.REFERRED,
        Action.CLOSED,
        Action.REOPENED,
    }
)
