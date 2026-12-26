#!/bin/bash
# Ensayo completo en el entorno local: copia, restaura en destino aislado, compara y purga.
set -euo pipefail
source_url="$DATABASE_URL"; source_bucket="${S3_BUCKET:-pulso-fotos}"
work="$(mktemp -d)"; export BACKUP_DIR="$work"
age-keygen -o "$work/clave.txt" 2> /dev/null
export AGE_RECIPIENT; AGE_RECIPIENT="$(age-keygen -y "$work/clave.txt")"
stamp="$(bash ops/backup.sh | tail -1)"
echo "Copia $stamp: $(du -ch "$work"/*.age | tail -1 | cut -f1) cifrados"
grep -qa "CREATE TABLE" "$work"/*.age && { echo "La copia no está cifrada"; exit 1; }

target="pulso_restore_drill"
counts="SELECT (SELECT count(*) FROM reports_report), (SELECT count(*) FROM reports_photo), (SELECT count(*) FROM review_auditevent), (SELECT count(*) FROM notifications_outboxevent)"
before="$(psql "$source_url" -Atc "$counts")"
psql "$source_url" -qc "CREATE DATABASE $target"
trap 'psql "$source_url" -qc "DROP DATABASE IF EXISTS $target WITH (FORCE)"' EXIT
export DATABASE_URL="${source_url%/*}/$target" S3_BUCKET="${source_bucket}-ensayo"
python manage.py ensure_bucket
bash ops/restore.sh "$stamp" "$work/clave.txt"
after="$(psql "$DATABASE_URL" -Atc "$counts")"
echo "Origen     (reportes|fotos|historial|avisos): $before"
echo "Restaurado (reportes|fotos|historial|avisos): $after"
[ "$before" = "$after" ] || { echo "Los conteos no coinciden"; exit 1; }
echo "Purga en el destino con plazo de cero días:"
REPORT_RETENTION_DAYS=0 python manage.py purge_expired
REPORT_RETENTION_DAYS=0 python manage.py purge_expired --execute
echo "Cerrados tras la purga: $(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM reports_report WHERE status = 'closed'")"
echo "Ensayo correcto."
