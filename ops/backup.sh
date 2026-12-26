#!/bin/bash
# Copia cifrada de base y fotos. Requiere AGE_RECIPIENT (clave pública) y DATABASE_URL propietaria.
# La clave privada no debe estar en el servidor que hace las copias.
set -euo pipefail
: "${AGE_RECIPIENT:?define AGE_RECIPIENT}" "${DATABASE_URL:?define DATABASE_URL}"
out="${BACKUP_DIR:-/backups}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
# Primero la base: una foto que llegue en medio queda de más, nunca de menos.
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" | age -r "$AGE_RECIPIENT" > "$out/base-$stamp.dump.age.part"
python manage.py export_photos | age -r "$AGE_RECIPIENT" > "$out/fotos-$stamp.tar.age.part"
mv "$out/base-$stamp.dump.age.part" "$out/base-$stamp.dump.age"
mv "$out/fotos-$stamp.tar.age.part" "$out/fotos-$stamp.tar.age"
echo "$stamp"
