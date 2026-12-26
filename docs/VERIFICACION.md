# Evidencia de pruebas

Ejecutado el 26 de diciembre de 2026 con datos sintéticos. Equipo: AMD Ryzen 5 5600H, 24 GB, Windows 11, Docker 29.9.3 con 12 CPU y 11,4 GB, compartido con otros contenedores. Python 3.13, Django 5.2.20, PostgreSQL 17, Playwright 1.66.0.

## Resultados

| Comprobación | Resultado |
|---|---|
| Ruff, formato, mypy (80 archivos), migraciones sin cambios | Sin errores |
| `check --deploy` con configuración de producción | Sin avisos. Silenciado `W021` (precarga HSTS): lo decide quien administra el dominio |
| `pip-audit` | 1 aviso exceptuado y justificado en [AMENAZAS.md](AMENAZAS.md#dependencias) |
| Gitleaks sobre el historial | Sin secretos |
| Unidad e integración contra PostgreSQL, S3 y SMTP reales locales | 128 de 128 |
| Integración continua en GitHub, checkout limpio en Ubuntu | 6 de 6 trabajos |
| Navegador, Chromium | 18 de 18 |
| Navegador, WebKit | 17 de 18; 1 omitida |
| Imagen de producción con proxy TLS | Sana, sin root, sistema de solo lectura |
| Copia cifrada, restauración y purga | 7 reportes, 3 fotos, 16 eventos y 7 avisos idénticos; purga posterior correcta |

La prueba omitida en WebKit es la página sin conexión: Playwright solo simula de forma fiable un service worker sin red en Chromium. **Falta comprobarla en un iPhone.**

## Criterios de aceptación

| Criterio | Evidencia |
|---|---|
| Solo relato, sin cuenta ni JS: recibo, una fila, un aviso | `test_text_only_without_javascript` |
| Aparece en una bandeja abierta en menos de 15 s | `test_new_report_reaches_open_tray` |
| La misma clave nunca duplica: doble clic, 8 envíos simultáneos, respuesta perdida tras el commit | `test_double_click_creates_one_case`, `test_concurrent_double_submit_creates_one_case`, `test_lost_response_then_retry_is_one_case` |
| GPS denegado y foto inválida no impiden enviar | `test_location_denied_still_allows_sending`, `test_invalid_photo_never_cancels_text` |
| Fallo interno revierte todo, sin aviso ni éxito falso | `test_failure_after_insert_rolls_everything_back`, `test_database_down_is_503_and_never_success` |
| SMTP caído, arrendamiento vencido, recuperación de fallos | `tests/integration/test_outbox.py` |
| Dos operadores a la vez: uno gana, otro 409 | `test_two_operators_take_at_once` |
| Derivar y cerrar con historial | `test_full_review_flow_with_history`, `test_operator_works_a_case` |
| Nada recuperable tras salir | `test_nothing_recoverable_after_logout`, `test_photo_access_by_case` |
| Axe WCAG 2.2 AA, reflujo a 320 px y botones de 48 px en 360 y 1440 px | `tests/e2e/test_accessibility.py` |
| Teclado completo con foco visible | `test_keyboard_only` |

## Carga

10 envíos de texto por segundo durante 60 s desde 600 clientes independientes, contra la imagen de producción (3 procesos, 4 hilos) con proxy TLS. A los 25 s se mató el worker con SIGKILL y se reinició 6 s después.

| Medida | Resultado | Meta |
|---|---|---|
| Respuestas 201 | 600 de 600 | |
| p50, p95, p99, máximo | 24, 43, 64 y 81 ms | p95 menor a 1000 ms |
| Duplicados | 0 | 0 |
| Avisos entregados | 600 de 600 al primer intento | Sin pérdida |
| Espera del aviso, p95 y máximo | 5,8 y 8,4 s | Menor a 120 s |

La cuota por origen se amplió solo para esta medición, porque todos los clientes salían de una misma dirección. El límite de abuso se prueba aparte. Cliente y servidor compartían equipo y red local: no representa redes móviles ni capacidad de despacho.

## Pendiente

Nada de esto está aprobado:

- Objetivo de menos de 30 s de apertura a recibo: requiere medirlo con personas.
- Lector de pantalla (NVDA, VoiceOver, TalkBack) y teléfonos físicos, incluidos cámara, GPS real y teclado sobre el botón de envío.
- Instalación de la PWA en Android e iOS.
- Despliegue en Render y `render.yaml`; bucket y SMTP de un proveedor real; HSTS con dominio propio.
- Restauración con volúmenes grandes y medición de RTO.
- Validación jurídica del aviso de privacidad y los plazos.
- Prueba de intrusión independiente.
