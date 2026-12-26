#!/bin/sh
# Calidad estática y configuración segura. Se detiene en el primer fallo.
set -eu
export RUFF_NO_CACHE=true
ruff check .
ruff format --check .
mypy --cache-dir /tmp/mypy
python manage.py makemigrations --check --dry-run
echo "check --deploy con configuración de producción:"
PULSO_ENV=production SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  FINGERPRINT_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  METRICS_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  ALLOWED_HOSTS=reportes.example.org PUBLIC_BASE_URL=https://reportes.example.org \
  HSTS_SECONDS=31536000 HSTS_INCLUDE_SUBDOMAINS=true \
  python manage.py check --deploy --fail-level WARNING --tag security
# GHSA-rr9w-vmjp-9cg9 (Pillow) no tiene version corregida al 2026-12-26. Solo afecta a ImageMath con TIFF:
# aqui no se usa lo primero ni se acepta lo segundo. Retirar la excepcion cuando haya parche.
if grep -rn "ImageMath" pulso --include="*.py"; then echo "ImageMath esta prohibido, ver comentario"; exit 1; fi
pip-audit --progress-spinner off --ignore-vuln GHSA-rr9w-vmjp-9cg9
