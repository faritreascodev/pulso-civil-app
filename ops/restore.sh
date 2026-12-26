#!/bin/bash
# Restaura en una base VACÍA. Uso: restore.sh <marca> <archivo-clave-privada>
# DATABASE_URL y S3_BUCKET deben apuntar al destino, nunca al servicio en uso.
set -euo pipefail
stamp="${1:?marca de la copia}"; identity="${2:?clave privada age}"
in="${BACKUP_DIR:-/backups}"
tables="$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
if [ "$tables" != "0" ]; then echo "La base de destino no está vacía. No se tocó nada." >&2; exit 1; fi
age -d -i "$identity" "$in/base-$stamp.dump.age" | pg_restore --exit-on-error --no-owner --no-privileges -d "$DATABASE_URL"
age -d -i "$identity" "$in/fotos-$stamp.tar.age" | python manage.py import_photos
python manage.py apply_db_grants
echo "Restauración lista. Antes de abrir el servicio ejecuta purge_expired: la copia puede traer datos ya vencidos."
