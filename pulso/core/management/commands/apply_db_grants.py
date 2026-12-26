from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

# Tablas que el rol de ejecución solo puede leer y ampliar.
APPEND_ONLY = ("review_auditevent", "review_referral")
# Tablas cuyas filas solo borra el rol de purga.
NO_DELETE = ("reports_report", "reports_photo", "notifications_outboxevent", "accounts_user")
APP, PURGE = "pulso_app", "pulso_purge"


def grant_statements(schema: str = "public") -> list[str]:
    statements = [
        f"REVOKE ALL ON SCHEMA {schema} FROM PUBLIC",
        f"GRANT USAGE ON SCHEMA {schema} TO {APP}, {PURGE}",
        f"REVOKE ALL ON ALL TABLES IN SCHEMA {schema} FROM {APP}, {PURGE}",
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA {schema} TO {APP}",
        f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA {schema} TO {APP}",
        f"REVOKE INSERT, UPDATE, DELETE ON django_migrations FROM {APP}",
    ]
    statements += [f"REVOKE UPDATE, DELETE ON {t} FROM {APP}" for t in APPEND_ONLY]
    statements += [f"REVOKE DELETE ON {t} FROM {APP}" for t in NO_DELETE]
    purgeable = "reports_report, reports_photo, review_referral, review_auditevent, "
    purgeable += "notifications_outboxevent"
    statements.append(f"GRANT SELECT, DELETE ON {purgeable} TO {PURGE}")
    return statements


class Command(BaseCommand):
    help = "Aplica permisos mínimos a los roles de ejecución y purga. Requiere el rol propietario."

    def handle(self, *args: Any, **options: Any) -> None:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT rolname FROM pg_roles WHERE rolname IN (%s, %s)", [APP, PURGE])
            if len(cursor.fetchall()) != 2:
                raise CommandError(f"Crea antes los roles {APP} y {PURGE}. Ver docs/OPERACION.md.")
            for statement in grant_statements():
                cursor.execute(statement)
        self.stdout.write("Permisos de base aplicados.")
