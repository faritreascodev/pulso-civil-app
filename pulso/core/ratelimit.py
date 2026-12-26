import time

from django.conf import settings
from django.db import connection

from .crypto import fingerprint
from .models import RateBucket


class RateLimited(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__("rate limited")
        self.retry_after = retry_after


def hit(scope: str, subject: str, limit: int) -> None:
    """Cuenta un intento en la ventana vigente y lanza RateLimited si supera el límite."""
    size = settings.RATE_WINDOW_SECONDS
    now = int(time.time())
    window = now - now % size
    key = fingerprint(f"rate:{scope}", subject)
    table = connection.ops.quote_name(RateBucket._meta.db_table)
    with connection.cursor() as cursor:
        cursor.execute(
            f'INSERT INTO {table} (key, "window", count) VALUES (%s, %s, 1) '  # noqa: S608
            f'ON CONFLICT (key, "window") DO UPDATE SET count = {table}.count + 1 '
            "RETURNING count",
            [key, window],
        )
        count = cursor.fetchone()[0]
    if count > limit:
        raise RateLimited(retry_after=max(1, window + size - now))


def purge_old_buckets() -> int:
    cutoff = int(time.time()) - 2 * settings.RATE_WINDOW_SECONDS
    return RateBucket.objects.filter(window__lt=cutoff).delete()[0]
