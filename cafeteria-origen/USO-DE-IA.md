# Bitácora de Uso de IA — Cafetería Origen (REST a GraphQL)

Registro crítico del trabajo asistido por agentes de IA durante el desarrollo de **Cafetería Origen** en la rama `feat/santiago_vidal_final`, siguiendo el flujo SDD → TDD y las restricciones del proyecto (`"strict": true`, sin `any`, sin tocar tests para hacerlos pasar y con controles de seguridad)[cite: 6, 11].

---

## Entrada 1 — Falla 26 (Abuso de alias): conteo de alias vs. rate limit por intento
* **Qué falló en lo generado por el agente:** El agente propuso un control genérico de cantidad de campos en el AST sin distinguir alias ni contabilizar intentos repetidos de `login` dentro de una misma petición.
* **Cómo se detectó:** Al probar consultas con múltiples alias sobre `POST /graphql` en `localhost:8080`, se vio que un límite por cantidad total de nodos no frenaba de forma directa el abuso de alias ni cubría el vector de múltiples alias de `login`.
* **Cómo se corrigió:** Se definió un tope explícito de alias por operación (`MAX_ALIAS_OPERACION = 15`) en `src/graphql/seguridad.ts` dentro de `reglaLimitesConsulta`, devolviendo error `TOO_MANY_REQUESTS` antes de resolver la consulta, y se reforzó el control por intento de autenticación.

---

## Entrada 2 — Falla 27 y 28 (Profundidad y costo): cálculo de complejidad sobre relaciones anidadas
* **Qué falló en lo generado por el agente:** Una primera propuesta calculaba el costo sumando `1` por campo sin ponderar relaciones (`pedidos -> items -> producto -> variedad`) ni limitar la profundidad máxima del árbol.
* **Cómo se detectó:** Consultas profundamente anidadas o con varios bloques de `pedidos` pasaban el cálculo ingenuo y podían encarecer la ejecución en base de datos.
* **Cómo se corrigió:** Se fijó `MAX_PROFUNDIDAD_CONSULTA = 6` y `MAX_COMPLEJIDAD_OPERACION = 200` en `src/graphql/seguridad.ts`, ponderando campos y subselecciones para bloquear operaciones costosas o profundas con códigos consistentes (`BAD_USER_INPUT` / `TOO_MANY_REQUESTS`).

---

## Entrada 3 — Tipado estricto y Codegen: uso de `any` en resolvers y contexto
* **Qué falló en lo generado por el agente:** Al redactar resolvers y el contexto de Apollo Server, el agente recurrió a `any` en argumentos, `parent` o `ctx` para sortear incompatibilidades de tipos.
* **Cómo se detectó:** Fallaba `npx tsc --noEmit` al exigir tipado estricto (`"strict": true`) y prohibición de `any` en todo el proyecto.
* **Cómo se corrigió:** Se alinearon los resolvers con los tipos generados a partir de `src/graphql/schema.graphql` (`npm run codegen`), tipando explícitamente `contexto.ts`, `loaders.ts` y las entradas validadas con Zod sin usar `any`[cite: 6, 7].

---

## Entrada 4 — Resolvers delgados y reglas de dominio: duplicación de cálculo de precio
* **Qué falló en lo generado por el agente:** En una primera versión se sugirió calcular o recalcular precios de productos/ítems directamente dentro del resolver en lugar de delegar en la capa de dominio.
* **Cómo se detectó:** Se contrastó contra las reglas de negocio del proyecto, donde `Producto.precio` debe obtenerse siempre mediante `calcularPrecio()` en el servidor y los resolvers deben mantenerse delgados[cite: 7].
* **Cómo se corrigió:** Se movió/mantuvo la lógica en `services/` y reglas de dominio (`calcularPrecio()`), dejando los resolvers acotados a validación con Zod, chequeo de sesión/rol y llamada a servicios[cite: 6, 7].

---

## Entrada 5 — Manejo de errores GraphQL: fuga de detalles o códigos inconsistentes
* **Qué falló en lo generado por el agente:** Algunas ramas de error devolvían mensajes técnicos crudos o códigos que no seguían el catálogo esperado en `extensions.code`.
* **Cómo se detectó:** Al probar entradas inválidas y consultas sin sesión en `http://localhost:8080/graphql`, se verificó la necesidad de unificar mensajes en castellano y códigos como `BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN` y `TOO_MANY_REQUESTS` sin exponer stack traces[cite: 7, 8].
* **Cómo se corrigió:** Se centralizó la normalización en `formatearErrorGraphQL` (`src/graphql/seguridad.ts`) para garantizar respuestas limpias con `extensions.code` y sin detalles internos[cite: 7].