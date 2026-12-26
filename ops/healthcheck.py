"""Comprueba el propio contenedor usando un Host permitido."""

import os
import urllib.request

host = os.environ.get("ALLOWED_HOSTS", "localhost").split(",")[0].strip()
port = os.environ.get("PORT", "8000")
request = urllib.request.Request(f"http://127.0.0.1:{port}/salud/lista", headers={"Host": host})
urllib.request.urlopen(request, timeout=3)  # noqa: S310
