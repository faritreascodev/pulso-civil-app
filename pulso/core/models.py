from django.db import models


class RateBucket(models.Model):
    """Contador compartido entre procesos. La clave es un HMAC, no la dirección de origen."""

    key = models.CharField(max_length=64)
    window = models.BigIntegerField()
    count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["key", "window"], name="uniq_rate_bucket")]
        indexes = [models.Index(fields=["window"], name="idx_rate_window")]

    def __str__(self) -> str:
        return f"bucket {self.window}"
