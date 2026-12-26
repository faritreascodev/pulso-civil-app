"""Axe, reflujo a 320 px y tamaño de objetivos en cada pantalla."""

from typing import Any

import pytest
from axe_playwright_python.sync_playwright import Axe
from playwright.sync_api import Page

from pulso.reports.models import Report
from tests.conftest import new_report
from tests.e2e.conftest import sign_in

pytestmark = pytest.mark.e2e
TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]


def audit(page: Page, name: str) -> list[str]:
    problems = []
    result = Axe().run(page, options={"runOnly": {"type": "tag", "values": TAGS}})
    for violation in result.response["violations"]:
        nodes = [n["target"] for n in violation["nodes"]][:3]
        problems.append(f"{name}: {violation['id']} {nodes}")
    small = page.evaluate(
        """() => [...document.querySelectorAll('button,.btn,select,summary,input')]
        .filter(e => e.offsetParent && !['checkbox', 'radio', 'hidden'].includes(e.type))
        .filter(e => e.getBoundingClientRect().height < 47.5)
        .map(e => e.outerHTML.slice(0, 80))"""
    )
    problems += [f"{name}: menos de 48 px {s}" for s in small]
    size = page.viewport_size
    assert size
    page.set_viewport_size({"width": 320, "height": 640})
    overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    if overflow > 0:
        problems.append(f"{name}: desborda {overflow} px a 320")
    page.set_viewport_size(size)
    return problems


@pytest.mark.parametrize("width", [360, 1440])
def test_public_pages(open_context: Any, shot: Any, width: int) -> None:
    page = open_context(width, 900).new_page()
    problems = []
    for name, url in [
        ("inicio", "/"),
        ("privacidad", "/privacidad"),
        ("sin-conexion", "/sin-conexion"),
        ("ingreso", "/cuenta/ingresar"),
        ("activar", "/cuenta/activar"),
        ("error-404", "/no-existe"),
    ]:
        page.goto(url)
        shot(page, name)
        problems += audit(page, name)
    page.goto("/")
    page.get_by_role("button", name="Enviar reporte").click()
    problems += audit(page, "errores")
    page.get_by_label("¿Qué pasó?").fill("Humo")
    page.get_by_role("button", name="Enviar reporte").click()
    page.get_by_role("heading", name="Reporte recibido").wait_for()
    problems += audit(page, "recibo")
    assert problems == []


@pytest.mark.parametrize("width", [360, 1440])
def test_staff_pages(
    make_user: Any, operator: Any, open_context: Any, shot: Any, width: int
) -> None:
    everything = make_user("Todo", is_operator=True, is_supervisor=True, is_account_admin=True)
    cases = [
        new_report("Se derrumbó una pared y hay personas atrapadas.", place="Calle Inventada 12"),
        new_report(
            "Cables con chispas. " * 20,
            latitude="-0.18",
            longitude="-78.46",
            accuracy="12",
            alias="Vecina",
        ),
        new_report("Palabralarguísimasinespacios" * 12),
        new_report("Árbol caído, solo pasa un carril.", place="Entrada al Parque de Muestra"),
    ]
    Report.objects.filter(pk=cases[1].pk).update(
        status="in_review", priority="high", assignee=everything
    )
    Report.objects.filter(pk=cases[3].pk).update(status="closed", assignee=operator)
    page = open_context(width, 900).new_page()
    sign_in(page, everything)
    problems = []
    for name, url in [
        ("bandeja", "/panel?status=all"),
        ("caso-nuevo", f"/panel/{cases[0].id}"),
        ("caso-propio", f"/panel/{cases[1].id}"),
        ("caso-texto-largo", f"/panel/{cases[2].id}"),
        ("caso-cerrado-supervision", f"/panel/{cases[3].id}"),
        ("derivacion", f"/panel/{cases[1].id}/derivar"),
        ("avisos", "/panel/avisos"),
        ("cuentas", "/cuentas"),
        ("invitar", "/cuentas/invitar"),
        ("cuenta", f"/cuentas/{operator.pk}"),
    ]:
        page.goto(url)
        shot(page, name)
        page.evaluate("document.querySelectorAll('details').forEach(d => { d.open = true; })")
        problems += audit(page, name)
    assert problems == []
