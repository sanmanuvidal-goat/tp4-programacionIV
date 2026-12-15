# Bitácora de Uso de IA — Cafetería Origen (REST a GraphQL)

Registro crítico del trabajo asistido por agentes de IA durante el desarrollo de **Cafetería Origen**, siguiendo un flujo **Spec-Driven Development (SDD)** y **Test-Driven Development (TDD)** en 7 etapas bajo las restricciones del proyecto (`"strict": true`, prohibición de `any`, sin debilitar tests para hacerlos pasar y manteniendo los controles de seguridad).

---

## Entrada 1 — Falla 26 (Abuso de alias): conteo de alias vs. rate limit por intento
- **Qué falló en lo generado por el agente:** El agente propuso inicialmente un control genérico de cantidad de campos en el AST sin distinguir alias ni contabilizar intentos repetidos de `login` dentro de una misma petición.
- **Cómo se detectó:** Al probar consultas con múltiples alias sobre `POST /graphql` en `localhost:8080`, se observó que un límite por cantidad total de nodos no frenaba de forma directa el abuso de alias ni cubría el vector de múltiples alias de `login`.
- **Cómo se corrigió:** Se definió un tope explícito de alias por operación (`MAX_ALIAS_OPERACION = 15`) en `src/graphql/seguridad.ts` dentro de `validarLimitesOperacion`, devolviendo error `TOO_MANY_REQUESTS` antes de resolver la consulta, y contabilizando cada alias de `login` contra el limitador de fuerza bruta.

---

## Entrada 2 — Fallas 27 y 28 (Profundidad y costo): cálculo de complejidad sobre relaciones anidadas
- **Qué falló en lo generado por el agente:** Una primera propuesta calculaba el costo sumando `1` por campo sin ponderar relaciones (`pedidos -> items -> producto`) ni limitar la profundidad máxima del árbol.
- **Cómo se detectó:** Consultas profundamente anidadas o con múltiples bloques de colecciones pasaban el cálculo ingenuo y podían encarecer la ejecución en PostgreSQL.
- **Cómo se corrigió:** Se fijó `MAX_PROFUNDIDAD_CONSULTA = 6` y `MAX_COMPLEJIDAD_OPERACION = 200` en `src/graphql/seguridad.ts`, ponderando campos y subselecciones para bloquear operaciones costosas o profundas con códigos consistentes (`BAD_USER_INPUT` / `TOO_MANY_REQUESTS`).

---

## Entrada 3 — Tipado estricto y Codegen: uso de `any` en resolvers y contexto
- **Qué falló en lo generado por el agente:** Al redactar resolvers y el contexto de Apollo Server, el agente recurrió a `any` en argumentos, `parent` o `ctx` para sortear incompatibilidades de tipos.
- **Cómo se detectó:** Fallaban `npm run typecheck` (`tsc --noEmit`) y `npm run check:no-any` al exigir tipado estricto (`"strict": true`) y cero apariciones de `any` en `src/`.
- **Cómo se corrigió:** Se alinearon todos los resolvers con los tipos generados a partir de `src/graphql/schema.graphql` (`npm run codegen`), tipando explícitamente `context.ts`, `dataloaders.ts` y las entradas validadas con `Zod` sin usar `any`.

---

## Entrada 4 — Resolvers delgados y reglas de dominio: duplicación de cálculo de precio
- **Qué falló en lo generado por el agente:** En una primera versión se sugirió recalcular precios de productos directamente dentro del resolver en lugar de delegar en la capa de dominio.
- **Cómo se detectó:** Se contrastó contra las reglas de negocio del proyecto, donde `Producto.precio` debe obtenerse siempre mediante `calcularPrecio()` en el servidor y los resolvers deben mantenerse delgados.
- **Cómo se corrigió:** Se delegó el cálculo en `src/catalogo.ts` (`calcularPrecio()`), dejando los resolvers acotados a validación con `Zod`, verificación de sesión/rol y llamada a servicios (`src/servicios/`).

---

## Entrada 5 — Manejo de errores GraphQL: fuga de detalles o códigos inconsistentes
- **Qué falló en lo generado por el agente:** Algunas ramas de error devolvían mensajes técnicos crudos o códigos que no seguían el catálogo esperado en `extensions.code`.
- **Cómo se detectó:** Al probar entradas inválidas y consultas sin sesión en `http://localhost:8080/graphql`, se verificó la necesidad de unificar mensajes en castellano y códigos estándar (`BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`) sin exponer stack traces.
- **Cómo se corrigió:** Se centralizó la normalización en `formatearErrorGraphQL` (`src/graphql/seguridad.ts`) para garantizar respuestas limpias con `extensions.code` y sin detalles internos.

---

## Entrada 6 — Etapa 6 (Playwright E2E): desajuste de enum `TipoProducto` en los filtros de `index.html`
- **Qué falló en la migración inicial:** Los botones `.chip` del catálogo en `src/public/index.html` conservaban los valores en minúscula del backend REST (`data-tipo="espresso"`, `"filtrado"`, `"pasteleria"`), mientras que `src/graphql/schema.graphql` define `enum TipoProducto { EXPRESO FILTRADO PASTELERIA }`.
- **Cómo se detectó:** Al ejecutar el primer flujo E2E en Chromium (`tests/e2e/flujos.spec.ts`), `app.js` enviaba el valor en minúscula como variable GraphQL, la validación de esquema rechazaba el enum y la grilla quedaba vacía (`0` tarjetas).
- **Cómo se corrigió:** Se actualizaron los atributos `data-tipo` en `src/public/index.html` (`EXPRESO`, `FILTRADO`, `PASTELERIA`) para alinearlos con el contrato SDL, logrando que los 5 flujos E2E pasaran en verde.