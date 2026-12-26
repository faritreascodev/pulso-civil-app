from datetime import datetime, timedelta

from django import template
from django.utils import timezone
from django.utils.timesince import timesince

register = template.Library()


@register.filter
def ago(moment: datetime) -> str:
    """«hace 2 horas». Una sola unidad: basta para decidir y se lee de un vistazo."""
    if timezone.now() - moment < timedelta(minutes=1):
        return "hace menos de un minuto"
    return f"hace {timesince(moment, depth=1)}"
