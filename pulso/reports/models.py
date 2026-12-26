import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class Status(models.TextChoices):
    NEW = "new", "Nuevo"
    IN_REVIEW = "in_review", "En revisión"
    REFERRED = "referred", "Derivado"
    CLOSED = "closed", "Cerrado"


class Priority(models.TextChoices):
    UNSET = "unset", "Sin evaluar"
    HIGH = "high", "Alta"
    NORMAL = "normal", "Normal"
    LOW = "low", "Baja"


class Report(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    receipt_code = models.CharField(max_length=20, unique=True)
    idempotency_hash = models.CharField(max_length=64, unique=True)
    content_fingerprint = models.CharField(max_length=64)

    story = models.CharField(max_length=600)
    alias = models.CharField(max_length=60, blank=True)
    place = models.CharField(max_length=180, blank=True)
    latitude = models.DecimalField(max_digits=8, decimal_places=5, null=True)
    longitude = models.DecimalField(max_digits=8, decimal_places=5, null=True)
    accuracy_m = models.PositiveIntegerField(null=True)

    status = models.CharField(max_length=16, choices=Status.choices, default=Status.NEW)
    priority = models.CharField(max_length=8, choices=Priority.choices, default=Priority.UNSET)
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="cases"
    )
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    closed_at = models.DateTimeField(null=True)

    class Meta:
        indexes = [models.Index(fields=["status", "created_at", "id"], name="idx_report_queue")]
        constraints = [
            models.CheckConstraint(condition=~Q(story=""), name="report_story_required"),
            models.CheckConstraint(
                condition=Q(latitude=None, longitude=None, accuracy_m=None)
                | Q(
                    latitude__range=(-90, 90),
                    longitude__range=(-180, 180),
                    accuracy_m__isnull=False,
                ),
                name="report_location_complete",
            ),
            models.CheckConstraint(
                condition=Q(status__in=Status.values) & Q(priority__in=Priority.values),
                name="report_known_state",
            ),
        ]

    def __str__(self) -> str:
        return f"Reporte {self.receipt_code[:4]}"

    @property
    def has_coordinates(self) -> bool:
        return self.latitude is not None

    @property
    def has_location(self) -> bool:
        return bool(self.place) or self.has_coordinates


class Photo(models.Model):
    """Imagen saneada en almacenamiento privado. El original se descarta."""

    report = models.OneToOneField(Report, on_delete=models.CASCADE, related_name="photo")
    object_key = models.CharField(max_length=80, unique=True)
    source_fingerprint = models.CharField(max_length=64)
    size_bytes = models.PositiveIntegerField()
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return "foto"
