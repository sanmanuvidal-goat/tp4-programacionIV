# Plan Técnico — Pruebas E2E con Playwright

- **Base URL:** `process.env.E2E_BASE_URL || 'http://localhost:8080'` (aplicación corriendo en Docker).
- **Ejecución:** secuencial (`fullyParallel: false`, `workers: 1`) para evitar colisiones sobre la base de datos PostgreSQL.
- **Aislamiento:** reinicio determinístico antes de cada escenario (`mutation { resetear sembrar }`) en entorno `NODE_ENV=test` y espera de salud inicial (`/api/salud`).
- **Auditoría de red (`CA-E2E-4`):** registro de todas las peticiones `xhr` y `fetch` mediante `page.on('request', ...)` verificando que ninguna invoque rutas `/api/*` legadas.
- **Auditoría estática (`CA-E2E-5`):** inspección de los archivos `.js` en `src/public/js/` confirmando que `graphql.js` sea el único archivo que contiene llamadas a `fetch(`.