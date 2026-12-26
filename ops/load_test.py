"""Carga local: envíos de texto a ritmo fijo desde clientes sintéticos independientes.

Mide el servidor, no el límite de abuso: ejecútalo contra el ensayo con cuotas ampliadas.
Uso: load_test.py https://proxy [envíos por segundo] [segundos]
"""

import asyncio
import re
import statistics
import sys
import time
from collections import Counter

import httpx


async def client(base: str, number: int, results: list[tuple[int, float, str]]) -> None:
    async with httpx.AsyncClient(base_url=base, verify=False, timeout=30) as http:  # noqa: S501
        try:
            page = (await http.get("/")).text
            token = re.search(r'csrfmiddlewaretoken" value="([^"]+)', page)
            key = re.search(r'idempotency_key" value="([^"]+)', page)
            if not token or not key:
                raise ValueError("form")
            data = {
                "csrfmiddlewaretoken": token[1],
                "idempotency_key": key[1],
                "story": f"Carga sintética {number}",
            }
            headers = {"Accept": "application/json", "Referer": base + "/"}
            started = time.perf_counter()
            answer = await http.post("/reportes", data=data, headers=headers)
            elapsed = time.perf_counter() - started
            results.append((answer.status_code, elapsed, answer.json().get("code", "")))
        except (httpx.HTTPError, ValueError) as error:
            results.append((0, 0.0, type(error).__name__))


async def main(base: str, rate: int, seconds: int) -> None:
    results: list[tuple[int, float, str]] = []
    started = time.perf_counter()
    async with asyncio.TaskGroup() as group:
        for number in range(rate * seconds):
            await asyncio.sleep(max(0, started + number / rate - time.perf_counter()))
            group.create_task(client(base, number, results))
    good = sorted(e for s, e, _ in results if s == 201)
    codes = [c for s, _, c in results if s == 201]
    print(f"Envíos: {len(results)} en {time.perf_counter() - started:.1f} s")
    print(f"Respuestas: {dict(Counter(s for s, _, _ in results))}")
    print(f"Códigos repetidos: {len(codes) - len(set(codes))}")
    if len(good) > 1:
        cuts = statistics.quantiles(good, n=100)
        print(
            f"Latencia POST ms: p50 {cuts[49] * 1000:.0f}, p95 {cuts[94] * 1000:.0f}, "
            f"p99 {cuts[98] * 1000:.0f}, máx {good[-1] * 1000:.0f}"
        )


asyncio.run(main(sys.argv[1], int((sys.argv[2:] or ["10"])[0]), int((sys.argv[3:] or ["60"])[0])))
