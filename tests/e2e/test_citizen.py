import re
from typing import Any

import pytest
from playwright.sync_api import Page, Route, expect

from pulso.notifications.models import OutboxEvent
from pulso.reports.models import Photo, Report
from tests.conftest import picture

pytestmark = pytest.mark.e2e


def test_text_only_without_javascript(open_context: Any, shot: Any) -> None:
    page = open_context(java_script_enabled=False).new_page()
    page.goto("/")
    expect(page.get_by_text("Podrás agregarla en la pantalla siguiente")).to_be_visible()
    expect(page.get_by_role("button", name="Usar mi ubicación")).to_be_hidden()
    page.get_by_label("¿Qué pasó?").fill("Se derrumbó una pared y hay personas atrapadas.")
    page.get_by_role("button", name="Enviar reporte").click()
    expect(page.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    shot(page, "recibo-sin-js")
    files = {"name": "f.png", "mimeType": "image/png", "buffer": picture("PNG")}
    page.get_by_label("Foto JPEG, PNG o WebP").set_input_files(files)
    page.get_by_role("button", name="Agregar foto").click()
    expect(page.get_by_text("Foto recibida.")).to_be_visible()
    assert Report.objects.count() == OutboxEvent.objects.count() == Photo.objects.count() == 1


def test_complete_report_with_location_and_photo(open_context: Any, shot: Any) -> None:
    context = open_context(
        geolocation={"latitude": -0.180653, "longitude": -78.467838, "accuracy": 14.0},
        permissions=["geolocation"],
    )
    page = context.new_page()
    page.goto("/")
    shot(page, "formulario")
    page.get_by_label("¿Qué pasó?").fill("Hay humo en el edificio")
    page.get_by_label("¿Dónde ocurrió?").fill("Calle Inventada 12")
    page.get_by_role("button", name="Usar mi ubicación").click()
    expect(page.get_by_text("Precisión de 14 metros")).to_be_visible()
    big = picture(size=(3000, 2000), quality=98)
    page.locator("[data-photo-input]").set_input_files(
        {"name": "f.jpg", "mimeType": "image/jpeg", "buffer": big}
    )
    expect(page.get_by_alt_text("Vista previa")).to_be_visible()
    shot(page, "formulario-lleno")
    page.get_by_role("button", name="Enviar reporte").click()
    title = page.get_by_role("heading", name="Reporte recibido")
    expect(title).to_be_focused()
    expect(page.get_by_text("Foto recibida.")).to_be_visible()
    expect(page.get_by_text("Aún no lo ha revisado una persona.")).to_be_visible()
    shot(page, "recibo")
    code = page.locator("[data-receipt-code]").inner_text()
    page.reload()
    assert page.locator("[data-receipt-code]").inner_text() == code
    report = Report.objects.get()
    assert (str(report.latitude), report.accuracy_m) == ("-0.18065", 14)
    assert report.photo.width <= 2560


def test_location_denied_still_allows_sending(phone: Page, browser_name: str) -> None:
    phone.goto("/")
    phone.evaluate(
        "() => { navigator.geolocation.getCurrentPosition = (ok, no) => no({ code: 1 }); }"
    )
    phone.get_by_role("button", name="Usar mi ubicación").click()
    expect(phone.get_by_text("No hay permiso para usar la ubicación")).to_be_visible()
    phone.get_by_label("¿Qué pasó?").fill("Árbol caído")
    phone.get_by_role("button", name="Enviar reporte").click()
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_be_visible()


def test_invalid_photo_never_cancels_text(phone: Page, shot: Any) -> None:
    phone.goto("/")
    phone.get_by_label("¿Qué pasó?").fill("Fuga de agua")
    broken = {"name": "f.jpg", "mimeType": "image/jpeg", "buffer": b"\xff\xd8\xff rota"}
    phone.locator("[data-photo-input]").set_input_files(broken)
    phone.get_by_role("button", name="Enviar reporte").click()
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    expect(phone.get_by_text("La foto no se agregó.")).to_be_visible()
    shot(phone, "recibo-foto-fallida")
    assert Report.objects.count() == 1


def test_lost_response_then_retry_is_one_case(open_context: Any, shot: Any) -> None:
    # Sin service worker para que WebKit permita interceptar la red.
    phone = open_context(service_workers="block").new_page()
    calls = []

    def commit_then_drop(route: Route) -> None:
        calls.append(1)
        if len(calls) == 1:
            route.fetch()  # El servidor confirma, pero la respuesta no llega.
            route.abort()
        else:
            route.continue_()

    phone.route(re.compile(r"/reportes$"), commit_then_drop)
    phone.goto("/")
    phone.get_by_label("¿Qué pasó?").fill("Poste caído")
    phone.get_by_role("button", name="Enviar reporte").click()
    expect(phone.get_by_text("No pudimos confirmar la recepción")).to_be_visible()
    expect(phone.get_by_label("¿Qué pasó?")).to_have_value("Poste caído")
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_have_count(0)
    shot(phone, "sin-confirmar")
    phone.wait_for_timeout(800)
    assert len(calls) == 1  # Nada se reenvía solo.
    phone.get_by_role("button", name="Reintentar envío").click()
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    assert Report.objects.count() == OutboxEvent.objects.count() == 1


def test_double_click_creates_one_case(phone: Page) -> None:
    phone.goto("/")
    phone.get_by_label("¿Qué pasó?").fill("Choque")
    phone.get_by_role("button", name="Enviar reporte").dblclick()
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    assert Report.objects.count() == 1


def test_empty_story_is_explained_and_focused(phone: Page, shot: Any) -> None:
    phone.goto("/")
    phone.get_by_role("button", name="Enviar reporte").click()
    summary = phone.locator("[data-summary]")
    expect(summary).to_be_focused()
    summary.get_by_role("link").click()
    expect(phone.get_by_label("¿Qué pasó?")).to_be_focused()
    expect(phone.get_by_label("¿Qué pasó?")).to_have_attribute("aria-invalid", "true")
    shot(phone, "formulario-error")


def test_keyboard_only(phone: Page, browser_name: str) -> None:
    phone.goto("/")
    tab = "Alt+Tab" if browser_name == "webkit" else "Tab"  # Safari omite enlaces con Tab solo.
    reached = []
    for _ in range(16):
        phone.keyboard.press(tab)
        info = phone.evaluate(
            """() => { const e = document.activeElement, r = e.getBoundingClientRect();
            return [e.id || e.textContent.trim(), getComputedStyle(e).outlineStyle,
                    r.top >= 0 && r.bottom <= innerHeight]; }"""
        )
        reached.append(info[0])
        assert info[1] != "none", info
        assert info[2], f"foco fuera de vista: {info}"
        if info[0] == "story":
            phone.keyboard.type("Enviado con teclado")
        if info[0] == "Enviar reporte":
            phone.keyboard.press("Enter")
            break
    assert reached.index("story") < reached.index("place") < reached.index("alias")
    expect(phone.get_by_role("heading", name="Reporte recibido")).to_be_focused()


def test_offline_page_and_nothing_sensitive_cached(
    open_context: Any, browser_name: str, shot: Any
) -> None:
    if browser_name != "chromium":
        pytest.skip("Playwright solo simula service worker sin red de forma fiable en Chromium")
    context = open_context()
    page = context.new_page()
    page.goto("/")
    page.evaluate("navigator.serviceWorker.ready")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.get_by_label("¿Qué pasó?").fill("Dato privado")
    page.get_by_role("button", name="Enviar reporte").click()
    expect(page.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    cached = page.evaluate(
        """async () => { const out = [];
        for (const n of await caches.keys())
          for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname);
        return out; }"""
    )
    assert "/sin-conexion" in cached
    assert all(p == "/sin-conexion" or p.startswith("/static/") for p in cached)
    context.set_offline(True)
    page.goto("/recibo")
    expect(page.get_by_role("heading", name="No hay conexión")).to_be_visible()
    shot(page, "sin-conexion")
