# AGENTS.md — Cafetería Origen (TP Final: REST a GraphQL)

## Contexto y Stack Tecnológico
- **Proyecto:** Migración de la API REST de Cafetería Origen a GraphQL manteniendo todas las defensas de seguridad del TP4 (fallas 1 a 24) y sumando las defensas propias de GraphQL (fallas 25 a 32).
- **Runtime y Lenguaje:** Node.js >= 20, TypeScript con `"strict": true`.
- **Servidor GraphQL:** Apollo Server 4 (`@apollo/server`) montado sobre Express mediante `expressMiddleware` + `graphql` 16.
- **Validación y Tipado:** `zod` para validación de entrada en mutaciones y `@graphql-codegen/typescript-resolvers` para generar tipos desde `src/graphql/schema.graphql`.
- **Performance:** `dataloader` instanciado por cada petición HTTP en `src/graphql/contexto.ts`.
- **Testing:** Vitest (unitarios, resolvers, integración con Supertest), batería de seguridad (`npm run test:seguridad` y `npm run check:security`) y Playwright (`npm run test:e2e`).

## Flujo de Trabajo Obligatorio: SDD → TDD
1. **Herramienta SDD elegida:** `Spec-Kit` (carpeta `specs/NNN-nombre/` con `spec.md`, `plan.md` y `tasks.md`).
2. **Prohibido escribir código de producción sin especificación previa:** toda funcionalidad (F1 a F10) y toda falla de seguridad (25 a 32) debe tener primero su especificación con criterios de aceptación numerados en formato `Dado / Cuando / Entonces` (`CA-1`, `CA-2`, ...), fragmento SDL, casos de error con `extensions.code` y diseño.
3. **Orden estricto de commits por funcionalidad:**
   - `spec: <funcionalidad>` — especificación, plan y tareas.
   - `test: <funcionalidad> (rojo)` — tests unitarios/integración/seguridad referenciando explícitamente cada `CA-X` en el nombre del test, fallando antes de implementar.
   - `feat: <funcionalidad> (verde)` — implementación mínima que hace pasar los tests.
   - `refactor: <funcionalidad>` — limpieza opcional manteniendo tests en verde.
4. **REGLA CRÍTICA DE INTEGRIDAD DE TESTS:** El agente **NUNCA** puede modificar, debilitar ni borrar un test existente para lograr que pase. Si un test tiene un error de diseño o requisitos, primero se debe actualizar la especificación en un commit `spec:` separado y recién después ajustar el test con aprobación humana.

## Reglas de Arquitectura y Código
- **Cero `any`:** Prohibido el uso de `: any`, `as any` o `<any>` en todo el proyecto, incluidos los resolvers (usar los tipos generados por `npm run codegen`).
- **Resolvers delgados:** Los resolvers en `src/graphql/resolvers/` solo validan entrada con Zod, verifican sesión/rol y delegan a los servicios existentes en `src/services/`. Nunca duplicar lógica de negocio (como `calcularPrecio()`) en los resolvers.
- **Rutas REST permitidas:** Solo permanecen activas `POST /api/admin/imagenes` (subida de archivos con validaciones del TP4) y `GET /api/salud` (healthcheck). Todas las demás operaciones van únicamente por `POST /graphql`.
- **Manejo de errores:** Usar `GraphQLError` con `message` en castellano apto para el usuario y `extensions.code` estandarizado (`BAD_USER_INPUT`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`). Nunca exponer stack traces ni errores SQL.
- **Entorno de test:** Las mutaciones `resetear` y `sembrar` solo deben incluirse en el esquema cuando `NODE_ENV === 'test'`.

## Reglas de Seguridad Obligatorias (Fallas 1-32)
- **SQL Injection (Fallas 1-4):** Siempre consultas parametrizadas en `services/`, nunca concatenación de strings.
- **XSS (Fallas 5-7):** Nunca reflejar entrada del usuario sin sanitizar en `errors[].message`; el frontend siempre renderiza con `textContent`.
- **CSRF (Falla 8):** `csrfPrevention: true` en Apollo Server 4 + cookie de sesión `HttpOnly` y `SameSite`.
- **Fuerza bruta (Falla 12 y 26):** El rate limit de `login` se contabiliza por intento de mutación (incluyendo múltiples alias en una misma query), no por request HTTP.
- **Autorización (Fallas 18-19 y 30):** Verificar sesión y rol (`ADMIN`, `BARISTA`, `MOZO`, `CLIENTE`) tanto en resolvers raíz como en campos relacionales sensibles (ej. `Mesa.pedidos`). Un `ADMIN` no puede cambiar su propio rol.
- **Inyección de comandos (Falla 20):** `probarConexion` valida el `host` contra lista blanca estricta y nunca invoca un shell.
- **Límites propios de GraphQL (Fallas 25-32):**
  - Falla 25: `introspection: false` y sin Sandbox/Playground cuando `NODE_ENV === 'production'`.
  - Falla 26: Límite máximo de alias por operación.
  - Falla 27: Profundidad máxima de query = 6 (`graphql-depth-limit`).
  - Falla 28: Límite de costo/complejidad por operación y paginación con límite máximo.
  - Falla 29: Batching deshabilitado (`allowBatchedHttpRequests: false`) o máximo 5 operaciones.
  - Falla 31: Desactivar sugerencias de campos en errores en producción.
  - Falla 32: Límite de tamaño de body HTTP en `100kb`.

## Frontend (`public/js/`)
- Único módulo autorizado para llamadas HTTP: `public/js/graphql.js` mediante `consultar(operacion, variables)`. Ningún otro archivo JS del cliente puede llamar a `fetch`.
- Operaciones con nombre, parámetros exclusivamente vía `variables` (cero interpolación en el string de query) y revisión explícita del arreglo `errors` incluso con HTTP 200.