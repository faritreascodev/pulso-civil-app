"""Configuración por entorno. Sin PULSO_ENV explícito se asume producción y se exige todo."""

import os
import sys
from ipaddress import ip_network
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, "").strip()
    if value:
        return value
    if default is None:
        raise ImproperlyConfigured(f"Falta la variable de entorno {name}")
    return default


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    return default if not raw else raw in {"1", "true", "yes", "si", "sí"}


def env_int(name: str, default: int) -> int:
    return int(env(name, str(default)))


def env_list(name: str, default: str | None = "") -> list[str]:
    return [item.strip() for item in env(name, default).split(",") if item.strip()]


ENVIRONMENT = env("PULSO_ENV", "production")
if ENVIRONMENT not in {"production", "development", "test"}:
    raise ImproperlyConfigured("PULSO_ENV debe ser production, development o test")
IS_PRODUCTION = ENVIRONMENT == "production"
DEBUG = ENVIRONMENT == "development" and env_bool("DEBUG", False)
BUILDING_ASSETS = "collectstatic" in sys.argv


def secret(name: str) -> str:
    """En producción no hay valor de respaldo. La construcción de estáticos no usa secretos."""
    if IS_PRODUCTION and not BUILDING_ASSETS:
        value = env(name)
        if len(value) < 40:
            raise ImproperlyConfigured(f"{name} debe tener al menos 40 caracteres")
        return value
    return env(name, f"solo-para-{ENVIRONMENT}-{name.lower()}-no-es-un-secreto-real")


SECRET_KEY = secret("SECRET_KEY")
# Clave separada: rotar SECRET_KEY no debe romper la idempotencia ni las huellas guardadas.
FINGERPRINT_KEY = secret("FINGERPRINT_KEY")
METRICS_TOKEN = secret("METRICS_TOKEN")

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", None if IS_PRODUCTION and not BUILDING_ASSETS else "*")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
PUBLIC_BASE_URL = env(
    "PUBLIC_BASE_URL",
    None if IS_PRODUCTION and not BUILDING_ASSETS else "http://localhost:8000",
).rstrip("/")

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django_otp",
    "django_otp.plugins.otp_totp",
    "django_otp.plugins.otp_static",
    "pulso.core",
    "pulso.accounts",
    "pulso.reports",
    "pulso.review",
    "pulso.notifications",
    "pulso.web",
]

MIDDLEWARE = [
    "pulso.core.middleware.RequestLogMiddleware",
    "pulso.core.middleware.SecurityHeadersMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "pulso.core.middleware.BodyLimitMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django_otp.middleware.OTPMiddleware",
    "pulso.accounts.middleware.StaffSessionMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
]

ROOT_URLCONF = "pulso.urls"
WSGI_APPLICATION = "pulso.wsgi.application"
APPEND_SLASH = False
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "pulso.web.context.site",
            ],
        },
    }
]

DATABASES = {
    "default": dj_database_url.parse(
        env(
            "DATABASE_URL",
            None
            if IS_PRODUCTION and not BUILDING_ASSETS
            else "postgres://pulso_owner:local@db:5432/pulso",
        ),
        conn_max_age=60,
        conn_health_checks=True,
        ssl_require=IS_PRODUCTION and env_bool("DATABASE_SSL", True),
    )
}
DATABASES["default"].setdefault("OPTIONS", {}).update(
    {
        "connect_timeout": 5,
        "options": "-c statement_timeout=15000 -c lock_timeout=5000",
    }
)
if ENVIRONMENT == "test":
    # Permite correr partes de la suite en paralelo, cada una con su propia base.
    DATABASES["default"]["TEST"] = {"NAME": f"test_pulso_{env('TEST_DB_SUFFIX', 'main')}"}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
LOGIN_URL = "login"
OTP_TOTP_ISSUER = "Pulso Civil"

# Sesiones y cookies
SECURE_COOKIES = env_bool("SECURE_COOKIES", IS_PRODUCTION)
_COOKIE_PREFIX = "__Host-" if SECURE_COOKIES else ""
SESSION_COOKIE_NAME = f"{_COOKIE_PREFIX}pulso_session"
SESSION_COOKIE_SECURE = SECURE_COOKIES
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 10 * 60 * 60
STAFF_IDLE_SECONDS = env_int("STAFF_IDLE_MINUTES", 60) * 60
CSRF_COOKIE_NAME = f"{_COOKIE_PREFIX}pulso_csrf"
CSRF_COOKIE_SECURE = SECURE_COOKIES
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_FAILURE_VIEW = "pulso.web.views.errors.csrf_failure"
MESSAGE_STORAGE = "django.contrib.messages.storage.session.SessionStorage"

# Transporte. HSTS se activa solo tras validar el dominio (HSTS_SECONDS).
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", IS_PRODUCTION)
SECURE_REDIRECT_EXEMPT = [r"^salud/"]
SECURE_HSTS_SECONDS = env_int("HSTS_SECONDS", 0)
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("HSTS_INCLUDE_SUBDOMAINS", False)
SECURE_HSTS_PRELOAD = False
# Entrar en la lista de precarga es casi irreversible: lo decide quien administra el dominio.
SILENCED_SYSTEM_CHECKS = ["security.W021"]
SECURE_REFERRER_POLICY = "same-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
# Solo se cree en cabeceras de proxy si la conexión llega desde estas redes.
TRUSTED_PROXY_NETWORKS = [ip_network(item) for item in env_list("TRUSTED_PROXY_NETWORKS")]
if TRUSTED_PROXY_NETWORKS:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Tamaños
MAX_FORM_BYTES = 64 * 1024
MAX_PHOTO_BYTES = 8 * 1024 * 1024
MAX_PHOTO_PIXELS = 20_000_000
DATA_UPLOAD_MAX_MEMORY_SIZE = MAX_FORM_BYTES
DATA_UPLOAD_MAX_NUMBER_FIELDS = 30
DATA_UPLOAD_MAX_NUMBER_FILES = 1

# Cuotas de envío. La de origen es amplia porque muchas personas comparten red.
RATE_WINDOW_SECONDS = env_int("RATE_WINDOW_SECONDS", 600)
RATE_REPORTS_PER_ORIGIN = env_int("RATE_REPORTS_PER_ORIGIN", 60)
RATE_REPORTS_PER_SESSION = env_int("RATE_REPORTS_PER_SESSION", 6)
RATE_PHOTOS_PER_ORIGIN = env_int("RATE_PHOTOS_PER_ORIGIN", 60)
RATE_LOGIN_PER_ORIGIN = env_int("RATE_LOGIN_PER_ORIGIN", 40)
RATE_LOGIN_PER_ACCOUNT = env_int("RATE_LOGIN_PER_ACCOUNT", 10)
PHOTO_GRANT_SECONDS = 15 * 60

# Internacionalización: se guarda en UTC y se muestra en la zona configurada.
LANGUAGE_CODE = "es"
USE_I18N = True
USE_TZ = True
TIME_ZONE = env("DISPLAY_TIME_ZONE", "America/Guayaquil")

# Estáticos
STATIC_URL = "/static/"
STATIC_ROOT = Path(env("STATIC_ROOT", str(BASE_DIR / "staticfiles")))
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        if ENVIRONMENT != "production"
        else "whitenoise.storage.CompressedManifestStaticFilesStorage"
    },
}
WHITENOISE_USE_FINDERS = ENVIRONMENT != "production"
WHITENOISE_AUTOREFRESH = DEBUG

# Objetos privados (S3 compatible)
PHOTO_STORE = env("PHOTO_STORE", "pulso.reports.photo_store.S3PhotoStore")
S3_BUCKET = env("S3_BUCKET", "pulso-fotos")
S3_ENDPOINT_URL = env("S3_ENDPOINT_URL", "" if IS_PRODUCTION else "http://minio:9000")
S3_REGION = env("S3_REGION", "us-east-1")
S3_ACCESS_KEY = env("S3_ACCESS_KEY", "")
S3_SECRET_KEY = env("S3_SECRET_KEY", "")
S3_SERVER_SIDE_ENCRYPTION = env("S3_SERVER_SIDE_ENCRYPTION", "AES256" if IS_PRODUCTION else "none")

# Correo
ALERT_SENDER = env("ALERT_SENDER", "pulso.notifications.senders.SmtpAlertSender")
EMAIL_HOST = env("EMAIL_HOST", "" if IS_PRODUCTION else "mailpit")
EMAIL_PORT = env_int("EMAIL_PORT", 587 if IS_PRODUCTION else 1025)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", IS_PRODUCTION)
EMAIL_TIMEOUT = 15
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "pulso-civil@example.test")
GUARD_EMAIL = env("GUARD_EMAIL", "" if IS_PRODUCTION else "guardia@example.test")
MONITOR_EMAIL = env("MONITOR_EMAIL", GUARD_EMAIL or "monitor@example.test")

# Cola y vigilancia
OUTBOX_BATCH_SIZE = 10
OUTBOX_LEASE_SECONDS = 120
OUTBOX_RETRY_MINUTES = (1, 5, 15, 30, 60)
WORKER_POLL_SECONDS = 2
WORKER_STALE_SECONDS = 60
QUEUE_LATE_SECONDS = 120

# Retención (días). Los plazos definitivos requieren validación jurídica local.
REPORT_RETENTION_DAYS = env_int("REPORT_RETENTION_DAYS", 180)
AUDIT_RETENTION_DAYS = env_int("AUDIT_RETENTION_DAYS", 730)

# Operación
DEMO_MODE = env_bool("DEMO_MODE", True)
COVERAGE_NAME = env("COVERAGE_NAME", "Zona de demostración")
SERVICE_HOURS = env("SERVICE_HOURS", "")
DATA_CONTROLLER = env("DATA_CONTROLLER", "")
PRIVACY_CONTACT = env("PRIVACY_CONTACT", "")
EMERGENCY_PHONE = env("EMERGENCY_PHONE", "")
EMERGENCY_PHONE_VERIFIED = env_bool("EMERGENCY_PHONE_VERIFIED", False)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"safe_json": {"()": "pulso.core.logs.SafeJsonFormatter"}},
    "handlers": {"stdout": {"class": "logging.StreamHandler", "formatter": "safe_json"}},
    "root": {"handlers": ["stdout"], "level": "INFO"},
    "loggers": {
        "django": {"handlers": ["stdout"], "level": "INFO", "propagate": False},
        "django.server": {"handlers": [], "level": "CRITICAL", "propagate": False},
        "django.db.backends": {"handlers": [], "level": "CRITICAL", "propagate": False},
        "botocore": {"level": "WARNING"},
    },
}

if ENVIRONMENT == "test":
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
