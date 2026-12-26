#!/bin/bash
# Lo ejecuta PostgreSQL solo al crear el volumen. Separa ejecución y purga del propietario.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -v db="$POSTGRES_DB" -v app_pw="$APP_DB_PASSWORD" -v purge_pw="$PURGE_DB_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE pulso_app LOGIN PASSWORD :'app_pw';
CREATE ROLE pulso_purge LOGIN PASSWORD :'purge_pw';
GRANT CONNECT ON DATABASE :"db" TO pulso_app, pulso_purge;
SQL
