import re
import time
from typing import Any

import pytest
from playwright.sync_api import expect

from pulso.reports.models import Report
from tests.conftest import new_report, picture
from tests.e2e.conftest import sign_in

pytestmark = pytest.mark.e2e


def test_new_report_reaches_open_tray(operator: Any, open_context: Any, shot: Any) -> None:
    new_report("Caso anterior")
    tray = open_context(1440, 900).new_page()
    sign_in(tray, operator)
    tray.locator(".filters summary").focus()
    citizen = open_context().new_page()
    citizen.goto("/")
    citizen.get_by_label("¿Qué pasó?").fill("Se cayó un muro")
    citizen.get_by_role("button", name="Enviar reporte").click()
    expect(citizen.get_by_role("heading", name="Reporte recibido")).to_be_visible()
    started = time.monotonic()
    arrivals = tray.get_by_role("button", name="1 nuevo · Mostrar")
    expect(arrivals).to_be_visible(timeout=15000)
    assert time.monotonic() - started < 15
    assert tray.evaluate("document.activeElement.tagName") == "SUMMARY"
    expect(tray.get_by_text("Se cayó un muro")).to_have_count(0)
    shot(tray, "bandeja-llegada")
    arrivals.click()
    expect(tray.get_by_text("Se cayó un muro")).to_be_visible()
    expect(arrivals).to_be_hidden()


def test_operator_works_a_case(operator: Any, open_context: Any, shot: Any) -> None:
    citizen = open_context().new_page()
    citizen.goto("/")
    citizen.get_by_label("¿Qué pasó?").fill("Olor a gas. Mi número es 099 123 4567")
    citizen.locator("[data-photo-input]").set_input_files(
        {"name": "f.jpg", "mimeType": "image/jpeg", "buffer": picture(size=(640, 480))}
    )
    citizen.get_by_role("button", name="Enviar reporte").click()
    expect(citizen.get_by_text("Foto recibida.")).to_be_visible()

    page = open_context().new_page()
    sign_in(page, operator)
    page.goto("/panel?location=no")
    page.get_by_role("link", name=re.compile("Olor a gas")).click()
    expect(page.get_by_text("La ve quien lleva el caso")).to_be_visible()
    page.get_by_role("button", name="Tomar caso").click()
    expect(page.get_by_text("Tomaste el caso")).to_be_visible()
    page.get_by_role("link", name="Mostrar foto").click()
    expect(page.get_by_alt_text("Foto enviada con el reporte")).to_be_visible()
    page.get_by_role("button", name="Ocultar foto").click()
    page.get_by_role("radio", name="Alta").check()
    page.get_by_role("button", name="Guardar prioridad").click()
    expect(page.get_by_text("Prioridad guardada")).to_be_visible()
    shot(page, "caso-tomado")
    page.get_by_role("link", name="Preparar derivación").click()
    expect(page.locator(".note--warning li", has_text="099 123 4567")).to_be_visible()
    shot(page, "derivar")
    page.get_by_role("button", name="Registrar derivación").click()
    expect(page.get_by_role("alert")).to_be_focused()
    shot(page, "derivar-errores")
    page.get_by_label("Resumen para comunicar").fill("Olor a gas en un edificio.")
    page.get_by_label("Organismo").fill("Bomberos de prueba")
    page.get_by_label("Canal", exact=True).select_option("phone")
    page.get_by_label("Referencia", exact=True).fill("Turno A, caso 15")
    page.get_by_label("Ya comuniqué este resumen").check()
    page.get_by_role("button", name="Registrar derivación").click()
    expect(page.get_by_text("No implica que el organismo la haya aceptado")).to_be_visible()
    page.get_by_text("Cerrar el caso").click()
    page.get_by_role("button", name="Cerrar caso").click()
    expect(page.get_by_text("Caso cerrado.")).to_be_visible()
    shot(page, "caso-cerrado")
    page.get_by_role("link", name="Volver a la bandeja").click()
    assert "location=no" in page.url
    assert Report.objects.get().status == "closed"


def test_conflict_is_explained(operator: Any, operator2: Any, open_context: Any, shot: Any) -> None:
    report = new_report("Techo caído")
    first, second = open_context().new_page(), open_context().new_page()
    sign_in(first, operator)
    sign_in(second, operator2)
    for page in (first, second):
        page.goto(f"/panel/{report.id}")
    first.get_by_role("button", name="Tomar caso").click()
    second.get_by_role("button", name="Tomar caso").click()
    expect(second.get_by_role("alert")).to_contain_text("se adelantó")
    shot(second, "conflicto")


def test_connection_loss_and_expired_session(operator: Any, open_context: Any, shot: Any) -> None:
    # Sin service worker para que WebKit permita interceptar la red.
    page = open_context(service_workers="block").new_page()
    sign_in(page, operator)
    expect(page.get_by_text("No hay casos abiertos.")).to_be_visible()
    shot(page, "bandeja-vacia")
    page.route("**/panel/cambios*", lambda route: route.abort())
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.get_by_text("Sin conexión con el servidor")).to_be_visible()
    shot(page, "bandeja-sin-conexion")
    page.unroute("**/panel/cambios*")
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(page.get_by_text("Sin conexión con el servidor")).to_be_hidden()
    page.context.clear_cookies()
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.get_by_text("Tu sesión venció.")).to_be_visible()
    shot(page, "sesion-vencida")


def test_nothing_recoverable_after_logout(operator: Any, open_context: Any) -> None:
    report = new_report("CONTENIDO PRIVADO")
    page = open_context().new_page()
    sign_in(page, operator)
    page.goto(f"/panel/{report.id}")
    expect(page.get_by_text("CONTENIDO PRIVADO").first).to_be_attached()
    page.get_by_role("button", name="Salir").click()
    expect(page.get_by_text("Cerraste tu sesión.")).to_be_visible()
    page.go_back()
    page.wait_for_load_state()
    assert "CONTENIDO PRIVADO" not in page.content()
