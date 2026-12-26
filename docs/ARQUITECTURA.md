# Arquitectura

Una sola aplicación Next.js con PostgreSQL y un proceso que entrega avisos.

```mermaid
flowchart LR
  P[Teléfono] -->|JSON y fotos| W[Next.js]
  I[Institución] --> W
  W --> D[(PostgreSQL)]
  K[Worker] -->|cada 5 s| W
  W -->|push| G[Google, Mozilla, Apple, Microsoft]
  W -->|correo| S[SMTP]
```

## Recorrido de una ayuda

`abierta` → `en_camino` → `resuelta`. También puede quedar `cancelada` o `vencida` a los 21 días sin movimiento. Quien la publicó puede reabrirla mientras existan sus datos.

1. El teléfono genera una clave única. Reintentar con la misma clave devuelve la misma ayuda.
2. En una transacción se guardan la ayuda, su historial y los avisos por enviar. Si algo falla, no queda nada a medias.
3. Las fotos suben aparte: si una falla, la ayuda ya está publicada.
4. Una institución la toma. La fila se bloquea, así que dos no pueden tomarla a la vez.

## Decisiones

| Tema | Decisión | Motivo |
|---|---|---|
| Framework | Next.js 16 y TypeScript | Pantallas, API y PWA en un proyecto. Reemplaza la versión anterior en Django. |
| Datos | SQL directo con `postgres` | Las consultas de analítica se leen mejor sin ORM. |
| Fotos | WebP dentro de PostgreSQL | Pesan poco tras reducirlas y evitan operar otro servicio. Con miles diarias conviene pasarlas a S3: solo cambian `addPhoto` y `/api/foto`. |
| Cola | Tabla `outbox` | Un aviso no se pierde si se cae el proceso. No requiere Redis. |
| Quien pide no tiene cuenta | El teléfono guarda una llave | Registrarse frena a quien tiene urgencia. Si borra los datos del navegador, pierde el seguimiento; una institución aún puede cerrar la ayuda. |
| Celular no público | Lo ven instituciones aprobadas | Publicar números de personas damnificadas facilita estafas. Un particular deja el suyo y la persona decide si llama. |
| Barrio libre | Se acepta lo escrito y luego se revisa | Ninguna fuente pública tiene todos los barrios. |
| Correo | Un resumen cada 30 min como máximo por institución | En una emergencia, un correo por pedido satura la bandeja. El push sí es inmediato. |
