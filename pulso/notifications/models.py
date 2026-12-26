import uuid

from django.db import models


class DeliveryStatus(models.TextChoices):
    PENDING = "pending", "Pendiente"
    LEASED = "leased", "Enviando"
    SENT = "sent", "Enviado"
    FAILED = "failed", "Falló"


class Channel(models.TextChoices):
    EMAIL = "email", "Correo de guardia"


class OutboxEvent(models.Model):
    """Aviso pendiente, creado en la misma transacción que el reporte."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    report = models.ForeignKey("reports.Report", on_delete=models.CASCADE, related_name="alerts")
    channel = models.CharField(max_length=16, choices=Channel.choices, default=Channel.EMAIL)
    status = models.CharField(
        max_length=8, choices=DeliveryStatus.choices, default=DeliveryStatus.PENDING
    )
    attempts = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField()
    lease_token = models.UUIDField(null=True)
    lease_expires_at = models.DateTimeField(null=True)
    last_error = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField()
    sent_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["report", "channel"], name="uniq_alert_per_channel")
        ]
        indexes = [models.Index(fields=["status", "next_attempt_at"], name="idx_outbox_due")]

    def __str__(self) -> str:
        return f"{self.channel} {self.status}"


class WorkerPulse(models.Model):
    name = models.CharField(max_length=32, primary_key=True)
    beat_at = models.DateTimeField()

    def __str__(self) -> str:
        return self.name
