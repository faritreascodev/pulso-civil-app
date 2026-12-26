from argparse import ArgumentParser
from typing import Any

from django.core.management.base import BaseCommand, CommandError

from pulso.accounts.models import User
from pulso.accounts.use_cases import AccountError, Roles, invite, reset_access
from pulso.core.crypto import group_code


class Command(BaseCommand):
    help = "Crea la primera cuenta administradora, o recupera su acceso con --reset."

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("email")
        parser.add_argument("--name", default="Administración")
        parser.add_argument("--reset", action="store_true")

    def handle(self, *args: Any, **options: Any) -> None:
        try:
            if options["reset"]:
                user = User.objects.filter(email=options["email"].lower()).first()
                if user is None:
                    raise CommandError("No existe esa cuenta.")
                code = reset_access(None, user)
            else:
                if User.objects.filter(is_account_admin=True, is_active=True).exists():
                    raise CommandError("Ya hay administración activa. Invita desde el panel.")
                _, code = invite(None, options["email"], options["name"], Roles(account_admin=True))
        except AccountError as error:
            raise CommandError(str(error)) from None
        self.stdout.write(f"Código de activación, válido 48 h: {group_code(code)}")
        self.stdout.write("Úsalo en /cuenta/activar. No se volverá a mostrar.")
