# Pruebas

Resultados del 26 de diciembre de 2026, en la integración continua sobre una copia limpia (`046d2be`).

| Prueba | Resultado |
|---|---|
| Reglas, validación y catálogo | 32 de 32 |
| API con PostgreSQL y correo reales en contenedores | 13 de 13 |
| Chromium, tamaño teléfono | 11 de 11 |
| WebKit, el motor de Safari, tamaño teléfono | 10 de 11, 1 omitida: página sin conexión |
| Chromium, escritorio | 3 de 3 |
| Imágenes, arranque completo y proceso sin root | Pasa |
| Secretos en todo el historial | Ninguno |

Cubren envíos repetidos a la vez, respuesta perdida, cuotas, qué datos son públicos, borrado de GPS en fotos, dos instituciones a la vez, aprobación de instituciones, reintento de avisos, borrado a los 60 días y WCAG 2.2 AA automático, también a 320 px.

## A mano

- **Notificación push:** publicar una ayuda la hizo aparecer en Chrome y en Edge, por sus servicios reales, en Windows.
- **Copia y restauración:** mismos conteos y misma huella de las ayudas en una base nueva.

## Sin probar

- Teléfonos físicos, notificaciones en Android y iPhone, e instalación como app. En iPhone el push exige instalarla primero.
- Lector de pantalla y personas de la zona usando el formulario.
- Carga alta. Las pruebas de WebKit fallaron por lentitud al correr todo a la vez en un equipo ocupado y pasaron por separado y en la integración continua.
- Correo por un proveedor real y despliegue con HTTPS.
