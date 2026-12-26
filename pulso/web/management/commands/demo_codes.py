import time
from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django_otp.oath import totp

from pulso.accounts.models import User
from pulso.web import demo


class Command(BaseCommand):
    help = "Muestra los accesos ficticios y sus códigos vigentes. Solo en desarrollo."

    def handle(self, *args: Any, **options: Any) -> None:
        try:
            demo.ensure_demo_allowed()
        except RuntimeError as error:
            raise CommandError(str(error)) from None
        self.stdout.write(f"Contraseña de todas las cuentas: {demo.DEMO_PASSWORD}")
        for email, _, _ in demo.PEOPLE:
            user = User.objects.filter(email=email).first()
            device = user.totpdevice_set.first() if user else None  # type: ignore[attr-defined]
            if user is None or device is None:
                self.stdout.write(f"{email}: sin crear, ejecuta seed_demo")
                continue
            roles = ", ".join(user.role_names)
            self.stdout.write(f"{email}  código {totp(device.bin_key):06d}  ({roles})")
        self.stdout.write(f"Cambian en {30 - int(time.time()) % 30} s. Cada código sirve una vez.")
