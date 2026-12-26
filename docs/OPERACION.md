# Operación y recuperación

## Lista de salida

El sistema arranca en modo demostración. Con `DEMO_MODE=false`, la migración previa al arranque falla si falta un dato operativo obligatorio. Eso no reemplaza estas confirmaciones:

- [ ] Jurisdicción, cobertura horaria y turnos con nombre y reemplazo.
- [ ] Número oficial de emergencias confirmado con el organismo antes de `EMERGENCY_PHONE_VERIFIED=true`.
- [ ] Canales y contactos autorizados para derivar.
- [ ] Responsable de datos, base jurídica, aviso de privacidad y plazos de retención validados localmente.
- [ ] Responsable de incidentes y a quién avisar ante una fuga.
- [ ] Vigilancia externa de `/salud/lista` y `/salud/avisos` con alerta a teléfono.
- [ ] RPO y RTO acordados, copia diaria fuera del servidor y restauración ensayada.
- [ ] Región, costos y límites vigentes del proveedor.
- [ ] Prueba con personas: menos de 30 s de apertura a recibo, lector de pantalla y teléfonos físicos.
- [ ] Al menos dos administradores de cuentas y dos supervisores.

## Desplegar en un servidor con Compose

1. Copia `.env.example` a `.env`, complétalo y protégelo con `chmod 600 .env`.
2. Crea el bucket privado con cifrado y acceso público bloqueado.
3. `docker compose -f compose.prod.yaml build migrate && docker compose -f compose.prod.yaml up -d --wait`
4. Crea la primera cuenta y entrega el código por un canal seguro:
   `docker compose -f compose.prod.yaml exec web python manage.py create_initial_admin persona@organismo.org --name "Nombre Apellido"`
5. Con el dominio y el certificado validados, define `HSTS_SECONDS=31536000`.

`render.yaml` es una plantilla sin validar para Render. En una base gestionada crea antes los roles, con claves propias, y conecta la aplicación con `pulso_app`:

```sql
CREATE ROLE pulso_app LOGIN PASSWORD '...';
CREATE ROLE pulso_purge LOGIN PASSWORD '...';
```

La migración usa el rol propietario y ejecuta `apply_db_grants` en cada despliegue. Si hay un balanceador, define `TRUSTED_PROXY_NETWORKS` con sus redes o todas las personas compartirán una misma cuota.

**Volver atrás.** Etiqueta cada imagen con `APP_VERSION` y arranca la anterior. Las migraciones deben ser aditivas: elimina columnas solo un despliegue después de dejar de usarlas.

## Vigilar

| Señal | Dónde | Actuar cuando |
|---|---|---|
| Servicio y base | `/salud/lista` | No responde 200 |
| Avisos | `/salud/avisos` | Responde 503: worker sin pulso 60 s, cola de más de 2 min o fallos |
| Métricas | `/metricas` con `Authorization: Bearer $METRICS_TOKEN` | `pulso_oldest_unreviewed_seconds` supera lo acordado con la guardia |
| Latencia y errores | Registro JSON, evento `http_request`, campos `route`, `status`, `ms` | p95 de `submit` mayor a 1000 ms o respuestas 5xx |

El proceso `monitor` avisa por correo a `MONITOR_EMAIL`. Si falla el correo, esa alerta tampoco sale: por eso la vigilancia externa es obligatoria.

## Incidentes

**No salen correos.** Los reportes siguen en la bandeja. Avisa a la guardia que la revise. Corrige SMTP; los pendientes salen solos. Los que agotaron sus intentos (unos 111 min) se reintentan en Panel, Avisos. Puede haber duplicados: es entrega al menos una vez.

**El worker no responde.** `docker compose -f compose.prod.yaml restart worker`. Los avisos a medio enviar se recuperan a los 2 min.

**Base caída.** El formulario responde que no pudo confirmar y ofrece reintentar. No reinicies la web: reconecta sola.

**Bucket caído.** El texto se recibe igual y la persona ve que la foto falló.

**Cuenta comprometida.** Cuentas, persona, Desactivar. Cierra sus sesiones al instante. Revisa el historial por actor y reasigna sus casos.

**Se perdió el último acceso de administración.** `create_initial_admin correo --reset` desde el servidor.

**Rotar claves.** Cambiar `SECRET_KEY` cierra todas las sesiones. No cambies `FINGERPRINT_KEY` con el servicio abierto: invalida códigos de respaldo e impide reconocer reintentos en curso.

## Copias

Genera el par de claves fuera del servidor con `age-keygen` y guarda la privada en dos lugares seguros.

```sh
docker build --target ops -t pulso-civil-ops .
docker run --rm --env-file .env --network pulso-civil-prod_default \
  -e DATABASE_URL="postgres://pulso_owner:CLAVE@db:5432/pulso" -e DATABASE_SSL=false \
  -e AGE_RECIPIENT=age1... -v /ruta/copias:/backups pulso-civil-ops bash ops/backup.sh
```

Prográmalo a diario, envía los archivos a otro proveedor y aplica allí una expiración no mayor que la retención.

## Restaurar

1. Crea una base **vacía** y un bucket nuevo. El script se niega a escribir en una base con tablas.
2. `bash ops/restore.sh 20260101T030000Z /ruta/clave.txt` con `DATABASE_URL` y `S3_BUCKET` del destino.
3. Ejecuta la purga antes de abrir: la copia puede traer datos ya borrados.
4. Revisa `/salud/lista`, ingresa al panel y compara conteos.
5. Los avisos pendientes al momento de la copia se enviarán otra vez.

`make drill` ensaya todo esto en local. Repítelo cada trimestre con copias reales en un entorno aislado y anota cuánto tarda.

## Retención

```sh
docker compose -f compose.prod.yaml run --rm purge            # Simula
docker compose -f compose.prod.yaml run --rm purge --execute  # Borra de forma definitiva
```

Solo borra casos cerrados. Los abiertos antiguos requieren decisión humana: búscalos con el filtro «Más de 24 horas».
