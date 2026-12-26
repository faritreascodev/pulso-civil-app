import os

bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"
worker_class = "gthread"
workers = int(os.environ.get("WEB_CONCURRENCY", "3"))
threads = int(os.environ.get("WEB_THREADS", "4"))
timeout = 40
graceful_timeout = 30
keepalive = 5
max_requests = 5000
max_requests_jitter = 500
limit_request_line = 2048
limit_request_field_size = 8190
worker_tmp_dir = "/dev/shm"  # noqa: S108
# El registro de acceso de gunicorn incluye rutas y origen; lo sustituye pulso.http.
accesslog = None
errorlog = "-"
forwarded_allow_ips = "*"  # Django decide con TRUSTED_PROXY_NETWORKS a qué proxy creer.
