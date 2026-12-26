# Equivalente a make para Windows. Uso: .\tareas.ps1 setup | dev | codes | test | e2e | check | drill | rehearsal | load | stop
param([Parameter(Mandatory)][ValidateSet('setup','dev','codes','test','e2e','check','drill','rehearsal','rehearsal-stop','load','purge','stop')][string]$Tarea, [string]$Navegador = 'chromium')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$prod = @('compose','--env-file','ops/rehearsal.env','-f','compose.prod.yaml','-f','compose.rehearsal.yaml')
function Invoke-Docker { & docker @args; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
switch ($Tarea) {
  'setup' { Invoke-Docker compose build; Invoke-Docker compose up -d --wait web worker monitor; Invoke-Docker compose exec -T web python manage.py seed_demo }
  'dev' { Invoke-Docker compose up -d --wait web worker monitor; Write-Output 'Formulario: http://localhost:8000   Panel: http://localhost:8000/panel   Correos: http://localhost:8025' }
  'stop' { Invoke-Docker compose stop }
  'codes' { Invoke-Docker compose exec -T web python manage.py demo_codes }
  'test' { Invoke-Docker compose run --rm -T test }
  'e2e' { Invoke-Docker compose run --rm -T e2e pytest tests/e2e --browser $Navegador }
  'check' {
    Invoke-Docker compose run --rm -T test sh ops/quality.sh
    Invoke-Docker compose run --rm -T test
    Invoke-Docker compose run --rm -T e2e pytest tests/e2e --browser chromium --browser webkit
  }
  'drill' { Invoke-Docker compose build ops; Invoke-Docker compose run --rm -T ops bash ops/restore-drill.sh }
  'rehearsal' { Invoke-Docker build --target final -t pulso-civil:local .; Invoke-Docker @prod up -d --wait proxy worker monitor }
  'rehearsal-stop' { Invoke-Docker @prod stop }
  'load' {
    $env:RATE_REPORTS_PER_ORIGIN = '100000'
    Invoke-Docker @prod up -d --wait proxy worker monitor
    Invoke-Docker run --rm --network container:pulso-civil-rehearsal-proxy-1 -v "${PWD}/ops:/ops:ro" pulso-civil-dev python /ops/load_test.py https://localhost 10 60
  }
  'purge' { Invoke-Docker compose run --rm -T -e DATABASE_URL=postgres://pulso_purge:local@db:5432/pulso test python manage.py purge_expired }
}
