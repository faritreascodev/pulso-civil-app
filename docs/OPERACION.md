# Operación

## Antes de abrir al público

- [ ] Quién administra, en qué horario y quién lo reemplaza.
- [ ] Cómo se comprueba cada institución antes de darle acceso.
- [ ] Texto de privacidad revisado según la Ley Orgánica de Protección de Datos Personales.
- [ ] Coordinación con el COE cantonal o provincial, para no duplicar ni contradecir.
- [ ] Dominio con HTTPS. Sin él no hay notificaciones, ubicación ni instalación.
- [ ] SMTP real, con SPF y DKIM.
- [ ] Copia diaria fuera del servidor y una restauración ensayada.
- [ ] Prueba en teléfonos de gama baja con datos móviles, y con personas de la zona.

## Desplegar

Requiere PostgreSQL 15 o posterior y dos procesos: `web` y `worker` (imágenes `web` y `tools` del `Dockerfile`).

1. Define las variables de `.env.example`. `APP_URL` debe ser la dirección pública con `https://`; de ella dependen los enlaces y que la sesión viaje cifrada.
2. Genera los secretos con `npm run -s claves` y guárdalos. **No cambies las claves VAPID**: anula todas las suscripciones. Si cambias `APP_SECRET`, un envío que se esté reintentando en ese momento se publica, pero pierde el seguimiento.
3. `TRUSTED_PROXIES`: cuántos proxies tuyos hay delante. Con 0, todas las personas comparten una misma cuota de 40 pedidos por hora. Detrás de un proxy suele ser 1. El proxy debe agregar `X-Forwarded-For`, y la aplicación no debe quedar accesible sin él.
4. Ejecuta `node scripts/migrate.mjs` antes de cada versión.
5. Crea la primera cuenta con `create-admin.mjs`.
6. Con todo listo, `DEMO_MODE=false`.

Sin worker propio, un cron puede llamar cada minuto a `POST /api/tareas`, y una vez al día a `POST /api/tareas?limpieza`, con `Authorization: Bearer $TASKS_SECRET`. Sin la limpieza diaria **no se borran los datos personales**.

## Vigilar

`GET /api/salud` responde 503 si falla la base o si un aviso lleva más de 5 minutos en cola. Revisa además «Entrega de avisos» en Analítica.

| Situación | Qué hacer |
|---|---|
| No llegan correos | Revisa SMTP. Se reintenta ocho veces, durante cerca de una hora. Los pedidos siguen en el panel. |
| Publicación falsa | Panel, abrir la ayuda, Ocultar al público. Los reportes de la gente avisan, pero nunca ocultan solos. |
| Institución con mal uso | Administración, Suspender. Pierde el acceso al instante. El historial de cada ayuda muestra quién vio los contactos. |

## Copias

```sh
docker compose exec -T db pg_dump -U pulso -Fc pulso > pulso.dump
docker compose exec -T db createdb -U pulso pulso_nueva
docker compose exec -T db pg_restore -U pulso -d pulso_nueva --no-owner < pulso.dump
```

La copia contiene datos personales: cífrala, y bórrala antes de 60 días. Tras restaurar, ejecuta la limpieza.

## Mapa

Usa los mosaicos públicos de OpenStreetMap, sin garantía y con límite de uso. Con mucho tráfico, contrata un proveedor y cambia la dirección en `MapView.tsx` y `proxy.ts`.
