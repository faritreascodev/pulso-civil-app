import os
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from django_otp.oath import totp
from django_otp.plugins.otp_totp.models import TOTPDevice
from playwright.sync_api import Browser, BrowserContext, Page

from pulso.reports.photo_store import get_photo_store
from tests.conftest import PASSWORD

os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")
SHOTS = Path("artifacts/capturas")


@pytest.fixture(autouse=True)
def _live(transactional_db: Any, live_server: Any, s3_store: Any, settings: Any) -> None:
    get_photo_store.cache_clear()
    settings.RATE_REPORTS_PER_SESSION = settings.RATE_REPORTS_PER_ORIGIN = 1000
    settings.RATE_LOGIN_PER_ORIGIN = 1000


@pytest.fixture
def base(live_server: Any) -> str:
    return live_server.url.replace("127.0.0.1", "localhost")


@pytest.fixture
def open_context(browser: Browser, base: str) -> Iterator[Callable[..., BrowserContext]]:
    opened: list[BrowserContext] = []

    def build(width: int = 360, height: int = 740, **options: Any) -> BrowserContext:
        context = browser.new_context(
            base_url=base,
            viewport={"width": width, "height": height},
            locale="es-EC",
            reduced_motion="reduce",
            **options,
        )
        context.set_default_timeout(10000)
        opened.append(context)
        return context

    yield build
    for context in opened:
        context.close()


@pytest.fixture
def phone(open_context: Any) -> Page:
    return open_context().new_page()


@pytest.fixture
def shot(browser_name: str) -> Callable[[Page, str], None]:
    def save(page: Page, name: str) -> None:
        SHOTS.mkdir(parents=True, exist_ok=True)
        width = page.viewport_size["width"] if page.viewport_size else 0
        page.screenshot(path=SHOTS / f"{name}-{width}-{browser_name}.png", full_page=True)

    return save


def sign_in(page: Page, user: Any) -> None:
    page.goto("/cuenta/ingresar")
    page.get_by_label("Correo").fill(user.email)
    page.get_by_label("Contraseña").fill(PASSWORD)
    page.get_by_role("button", name="Continuar").click()
    device = TOTPDevice.objects.get(user=user)
    page.get_by_label("Código de tu aplicación").fill(f"{totp(device.bin_key):06d}")
    page.get_by_role("button", name="Ingresar").click()
    page.wait_for_url(re.compile(r"/(panel|cuentas)"))
