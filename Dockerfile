# syntax=docker/dockerfile:1.7
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM python:3.13-slim-trixie AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy \
    PATH=/opt/venv/bin:$PATH
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app
WORKDIR /app

FROM base AS deps
COPY --from=uv /uv /bin/uv
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev

FROM deps AS dev
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen
COPY . .
USER app
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

# Navegadores reales. Usa el mismo lockfile y la misma versión de Python que producción.
FROM mcr.microsoft.com/playwright/python:v1.66.0-noble AS e2e
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_INSTALL_DIR=/opt/python PATH=/opt/venv/bin:$PATH
COPY --from=uv /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv python install 3.13 && uv sync --frozen
COPY . .
USER pwuser
CMD ["pytest", "tests/e2e"]

FROM base AS runtime
COPY --from=deps /opt/venv /opt/venv
COPY manage.py ./
COPY pulso ./pulso
COPY ops/gunicorn.conf.py ops/healthcheck.py ./ops/
RUN PULSO_ENV=production STATIC_ROOT=/app/staticfiles python manage.py collectstatic --noinput
ENV PULSO_ENV=production STATIC_ROOT=/app/staticfiles
USER app
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s \
  CMD ["python", "ops/healthcheck.py"]
CMD ["gunicorn", "-c", "ops/gunicorn.conf.py", "pulso.wsgi:application"]

# Herramientas de copia y restauración, separadas de la imagen que atiende tráfico.
FROM runtime AS ops
USER root
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client age \
    && rm -rf /var/lib/apt/lists/*
COPY ops ./ops
USER app
CMD ["bash", "ops/backup.sh"]

FROM runtime AS final
