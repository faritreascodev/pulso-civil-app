# Pulso Civil

Recepción y revisión de reportes ciudadanos para un piloto con una sola organización. Cualquier persona envía un relato sin cuenta y recibe un código. El personal lo revisa en una bandeja privada, lo deriva por sus canales oficiales y deja constancia.

> **Modo demostración.** Nadie atiende casos reales. No sustituye al servicio de emergencias ni acredita capacidad para despacho oficial. Antes de operar completa [la lista de salida](docs/OPERACION.md#lista-de-salida).

## Empezar

Solo necesitas Docker con Compose. No hay que contratar nada.

| Tarea | Linux o macOS | Windows (PowerShell) |
|---|---|---|
| Construir, migrar y cargar datos ficticios | `make setup` | `.\tareas.ps1 setup` |
| Levantar | `make dev` | `.\tareas.ps1 dev` |
| Ver accesos ficticios y códigos vigentes | `make codes` | `.\tareas.ps1 codes` |
| Unidad e integración | `make test` | `.\tareas.ps1 test` |
| Navegador real | `make e2e BROWSER=webkit` | `.\tareas.ps1 e2e webkit` |
| Todo lo que revisa la CI | `make check` | `.\tareas.ps1 check` |
| Ensayar copia y restauración | `make drill` | `.\tareas.ps1 drill` |
| Ensayar producción con TLS local | `make rehearsal` | `.\tareas.ps1 rehearsal` |

Si PowerShell bloquea el script: `powershell -ExecutionPolicy Bypass -File .\tareas.ps1 setup`.

- Formulario: <http://localhost:8000>
- Panel: <http://localhost:8000/panel>
- Correos capturados: <http://localhost:8025>

El panel pide correo, contraseña y un código de seis dígitos. En desarrollo, la tarea `codes` muestra los tres para cada persona ficticia. Cada código sirve una sola vez.

## Qué incluye

**Ciudadanía.** Formulario que funciona sin JavaScript, ubicación solo a pedido, foto opcional que nunca bloquea el texto, reintento sin duplicados cuando se pierde la conexión, recibo con código, instalable como aplicación y página sin conexión.

**Personal.** Invitación con código de un uso, segundo factor obligatorio, códigos de respaldo, bandeja que se actualiza cada 10 s, filtros, toma de casos, prioridad, derivación manual con aviso de posibles datos personales, cierre, reapertura, reasignación, historial de solo adición y cola de avisos fallidos.

**Operación.** Avisos por correo sin datos del caso, reintentos, vigilancia independiente del worker, métricas, retención con simulación previa, copias cifradas y restauración ensayada.

No incluye, por decisión: mapa público, registro ciudadano, clasificación con IA, chat ni aplicaciones nativas.

## Código

```
pulso/reports        reporte, validación, CreateReport, AttachPhoto, retención
pulso/review         reglas de transición puras, asignación, derivación, historial
pulso/notifications  cola en PostgreSQL, worker, correo, vigilancia
pulso/accounts       identidad, segundo factor, roles, recuperación
pulso/web            adaptador HTTP, plantillas, estilos y scripts
pulso/core           cuotas, registros seguros, cabeceras, criptografía
```

Las vistas traducen HTTP; los casos de uso deciden y delimitan la transacción. Fotos y avisos salen por dos puertos pequeños, `PhotoStore` y `AlertSender`.

## Documentos

- [Arquitectura](ARQUITECTURA.md)
- [Decisiones y versiones](docs/DECISIONES.md)
- [Operación y recuperación](docs/OPERACION.md)
- [Modelo de amenazas](docs/AMENAZAS.md)
- [Evidencia de pruebas y pendientes](docs/VERIFICACION.md)

La tipografía Source Sans 3 se distribuye bajo la [licencia OFL](pulso/web/static/fonts/OFL-LICENSE.txt).
