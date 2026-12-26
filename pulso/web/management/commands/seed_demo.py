from typing import Any

from django.core.management.base import BaseCommand, CommandError

from pulso.web import demo


class Command(BaseCommand):
    help = "Carga personas y casos ficticios. Solo en desarrollo."

    def handle(self, *args: Any, **options: Any) -> None:
        try:
            people = demo.create_people()
        except RuntimeError as error:
            raise CommandError(str(error)) from None
        created = demo.create_cases(people["operacion@example.test"])
        self.stdout.write(f"Personas de prueba: {len(people)}. Casos creados: {created}.")
        self.stdout.write("Usa «demo_codes» para ver correos, contraseña y códigos vigentes.")
