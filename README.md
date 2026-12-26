# Pulso Civil

Conecta a quienes necesitan ayuda en la provincia de Esmeraldas, Ecuador, con instituciones y personas que pueden darla.

- **Quien necesita ayuda** la publica en un minuto, sin cuenta: qué necesita, para cuántas personas, dónde, fotos, nombre y celular.
- **Quien quiere ayudar** mira la lista o el mapa, deja su número o recibe avisos de su zona.
- **Las instituciones** se registran, reciben los pedidos de sus cantones, ven el contacto y se hacen cargo sin duplicar esfuerzos.
- **Todos** ven qué hace falta y dónde, con cifras por cantón, barrio, día y tipo de ayuda.

> Mientras `DEMO_MODE` no sea `false`, la aplicación avisa que nadie atiende casos reales. No reemplaza al ECU 911.

## Empezar

Necesitas Docker y Node 22 o posterior.

```sh
npm install
cp .env.example .env
npm run -s claves        # pega las cuatro líneas en .env
docker compose up -d --build --wait web worker
npm run db:demo          # opcional: datos ficticios
```

| Qué | Dónde |
|---|---|
| Aplicación | <http://localhost:3000> |
| Correos capturados | <http://localhost:8026> |
| Primera cuenta de administración | `npm run admin -- correo@dominio "Nombre"` |

Para programar: `docker compose up -d db mail`, luego `npm run db:migrate` y `npm run dev`. En otra terminal, `npm run worker`.

| Comprobar | Comando |
|---|---|
| Tipos, estilo y reglas | `npm run typecheck && npm run lint && npm test` |
| API y navegadores | `npx playwright install chromium webkit`, `npm run build`, `npm run e2e` |

## Código

```
data/            cantones, parroquias, barrios y calles
db/migrations/   esquema de PostgreSQL
scripts/         migraciones, worker, primera cuenta, datos ficticios, catálogo
src/lib/         reglas: publicar, estados, avisos, sesiones, analítica
src/app/         páginas y API
src/components/  formulario, mapa, gráficos
```

Más detalle: [arquitectura y decisiones](docs/ARQUITECTURA.md), [operación](docs/OPERACION.md), [datos geográficos](docs/DATOS.md), [seguridad y privacidad](docs/SEGURIDAD.md) y [pruebas](docs/PRUEBAS.md).
