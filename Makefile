# En Windows sin make: usa .\tareas.ps1 con los mismos nombres.
.PHONY: setup dev stop codes test e2e check drill rehearsal rehearsal-stop load purge
RUN = docker compose run --rm -T
PROD = docker compose --env-file ops/rehearsal.env -f compose.prod.yaml -f compose.rehearsal.yaml

setup: ## Construye imágenes, migra y carga datos ficticios
	docker compose build
	docker compose up -d --wait web worker monitor
	docker compose exec -T web python manage.py seed_demo

dev: ## Levanta la aplicación en http://localhost:8000
	docker compose up -d --wait web worker monitor
	@echo "Formulario: http://localhost:8000   Panel: http://localhost:8000/panel   Correos: http://localhost:8025"

stop:
	docker compose stop

codes: ## Accesos ficticios y códigos vigentes
	@docker compose exec -T web python manage.py demo_codes

test: ## Unidad e integración contra PostgreSQL, S3 y SMTP locales
	$(RUN) test

e2e: ## Navegadores reales. BROWSER=chromium o webkit
	$(RUN) e2e pytest tests/e2e --browser $(or $(BROWSER),chromium)

check: ## Todo lo que corre la integración continua
	$(RUN) test sh ops/quality.sh
	$(RUN) test
	$(RUN) e2e pytest tests/e2e --browser chromium --browser webkit

drill: ## Ensaya copia, restauración y purga en un destino aislado
	docker compose build ops
	$(RUN) ops bash ops/restore-drill.sh

rehearsal: ## Imagen de producción con proxy TLS en https://localhost:8443
	docker build --target final -t pulso-civil:local .
	$(PROD) up -d --wait proxy worker monitor

rehearsal-stop:
	$(PROD) stop

load: ## Carga de 10 envíos por segundo durante 60 s contra el ensayo
	RATE_REPORTS_PER_ORIGIN=100000 $(PROD) up -d --wait proxy worker monitor
	docker run --rm --network container:pulso-civil-rehearsal-proxy-1 -v ./ops:/ops:ro pulso-civil-dev python /ops/load_test.py https://localhost 10 60

purge: ## Simula la retención en desarrollo
	$(RUN) -e DATABASE_URL=postgres://pulso_purge:local@db:5432/pulso test python manage.py purge_expired
