from django.conf import settings
from django.db import models

from .actions import Action


class AuditEvent(models.Model):
    """Historial de solo adición. El rol de ejecución no tiene UPDATE ni DELETE en esta tabla.

    ``report`` no tiene restricción en base: la huella de lo hecho sobrevive a la purga del caso.
    """

    report = models.ForeignKey(
        "reports.Report",
        null=True,
        on_delete=models.DO_NOTHING,
        db_constraint=False,
        related_name="history",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+"
    )
    subject = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+"
    )
    action = models.CharField(max_length=32, choices=Action.choices)
    from_status = models.CharField(max_length=16, blank=True)
    to_status = models.CharField(max_length=16, blank=True)
    reason = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["report", "created_at"], name="idx_audit_report")]

    def __str__(self) -> str:
        return self.action


class ReferralChannel(models.TextChoices):
    PHONE = "phone", "Teléfono institucional"
    RADIO = "radio", "Radio"
    EMAIL = "email", "Correo institucional"
    IN_PERSON = "in_person", "En persona"
    SYSTEM = "system", "Sistema del organismo"


class Referral(models.Model):
    """Constancia de una comunicación ya realizada fuera del sistema."""

    report = models.ForeignKey("reports.Report", on_delete=models.CASCADE, related_name="referrals")
    entity = models.CharField(max_length=120)
    channel = models.CharField(max_length=16, choices=ReferralChannel.choices)
    reference = models.CharField(max_length=120)
    communicated_at = models.DateTimeField()
    summary = models.TextField(max_length=1500)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return self.entity
