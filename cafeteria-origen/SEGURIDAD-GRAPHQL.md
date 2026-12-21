# Seguridad GraphQL — Cafetería Origen (Fallas 25 a 32)

Este documento detalla el análisis, la mitigación y la cobertura de pruebas automatizadas de las vulnerabilidades específicas de GraphQL (fallas **25 a 32**) incorporadas sobre las defensas OWASP heredadas del TP4 en **Cafetería Origen**.

---

## Falla 25: Introspección abierta en producción

- **Qué es:** Exposición del esquema completo (`__schema`, `__type`) y consultas de introspección en entornos productivos, facilitando el reconocimiento de tipos, consultas y mutaciones administrativas.
- **Cómo se observó en `localhost`:** Con Apollo Server habilitado sin restricción por entorno, las consultas de introspección sobre `http://localhost:8080/graphql` exponían el contrato SDL completo.
- **Cómo se corrigió:** En `src/app.ts` se condiciona `introspection` a `process.env.NODE_ENV !== 'production'` y se deshabilita la landing page interactiva en producción mediante `ApolloServerPluginLandingPageDisabled()`, sirviendo únicamente el endpoint `POST /graphql`.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-25 y CA-31: bloquea introspección y sugerencias de esquema en producción*).

---

## Falla 26: Abuso de alias (batching por alias / evasión de rate limit)

- **Qué es:** Envío de múltiples campos o mutaciones (como `login`) con distintos alias dentro de una sola petición HTTP para multiplicar operaciones en un único request y eludir controles por petición.
- **Cómo se observó en `localhost`:** Al enviar una consulta con más de 15 alias sobre `POST /graphql` en `http://localhost:8080/graphql`, se podían agrupar múltiples selecciones en una sola llamada.
- **Cómo se corrigió:** Se implementó el conteo de alias en `src/graphql/seguridad.ts` (`MAX_ALIAS_OPERACION = 15`) dentro de `validarLimitesOperacion`, devolviendo error `TOO_MANY_REQUESTS` antes de ejecutar los resolvers, y contabilizando cada intento fallido de `login` contra el limitador de fuerza bruta.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-26: rechaza consultas con más de 15 alias*) y `tests/dominio-y-validacion.test.ts`.

---

## Falla 27: Consultas profundas (anidamiento cíclico / DoS)

- **Qué es:** Consultas con demasiados niveles de anidamiento entre entidades relacionadas (por ejemplo `pedido -> mesa -> pedidos -> mesa ...`) que generan explosión combinatoria y sobrecarga en la base de datos.
- **Cómo se observó en `localhost`:** Consultas anidadas de profundidad superior a 6 niveles sobre `POST /graphql` recorrían relaciones cíclicas en cascada.
- **Cómo se corrigió:** Se fijó `MAX_PROFUNDIDAD_CONSULTA = 6` en `src/graphql/seguridad.ts` y se validó la profundidad máxima del AST de la operación activa antes de ejecutar resolvers, rechazando consultas que superen 6 niveles con `BAD_USER_INPUT`.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-27: rechaza consultas con profundidad mayor a 6*) y `tests/dominio-y-validacion.test.ts` (*valida profundidad y alias en AST sin tocar base de datos*).

---

## Falla 28: Consultas costosas (agotamiento de CPU/memoria)

- **Qué es:** Operaciones que solicitan múltiples colecciones y subselecciones pesadas en una sola consulta, elevando el costo de resolución y transferencia.
- **Cómo se observó en `localhost`:** Consultas combinando múltiples selecciones de colecciones anidadas (`pedidos` -> `items` -> `producto`) acumulaban un alto costo de ejecución en una única petición.
- **Cómo se corrigió:** Se definió `MAX_COMPLEJIDAD_OPERACION = 300` en `src/graphql/seguridad.ts` calculando el costo ponderado de campos y multiplicadores por subselección en el AST, bloqueando operaciones que excedan el umbral con `TOO_MANY_REQUESTS`.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-28: rechaza consultas que exceden la complejidad máxima permitida*).

---

## Falla 29: Batching sin límite en el payload HTTP

- **Qué es:** Envío de un arreglo JSON (`[{ query }, { query }, ...]`) con decenas o cientos de operaciones GraphQL en un único `POST /graphql` para saturar el servidor o evadir límites por request.
- **Cómo se observó en `localhost`:** Enviar un array de operaciones en `POST /graphql` sin validación previa de estructura permitía procesar lotes en una sola llamada HTTP.
- **Cómo se corrigió:** Se agregó un middleware en `src/app.ts` sobre `/graphql` que rechaza cualquier cuerpo en formato arreglo (`Array.isArray(req.body)`) con estado HTTP `400 Bad Request` antes de llegar a Apollo Server.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-29: rechaza batching por arreglo JSON en POST /graphql*).

---

## Falla 30: Autorización por campo (acceso vía relaciones anidadas)

- **Qué es:** Proteger únicamente los resolvers raíz (`Query`/`Mutation`) pero dejar expuestos campos o relaciones sensibles cuando se alcanzan desde otro tipo del grafo.
- **Cómo se observó en `localhost`:** Al consultar un pedido por su identificador público (`pedido(id) { mesa { pedidos { id } } }`), un usuario anónimo podía intentar recorrer todos los pedidos históricos de esa mesa si el campo relacional no verificaba permisos.
- **Cómo se corrigió:** En `src/graphql/resolvers/tipos.ts`, el resolver de campo `Mesa.pedidos` exige sesión activa con rol `mozo`, `barista` o `admin`, lanzando `UNAUTHENTICATED` si no se cumplen los permisos.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-30: protege campos relacionales sensibles según rol*) y `tests/graphql.test.ts` (*CA-7, CA-8 y CA-13: protege Mesa.pedidos*).

---

## Falla 31: Sugerencias de esquema en mensajes de error

- **Qué es:** Mensajes automáticos del tipo *"Did you mean ...?"* al escribir mal un campo o mutación, filtrando nombres de operaciones restringidas o internas del esquema.
- **Cómo se observó en `localhost`:** Al enviar un nombre de campo inexistente similar a uno válido del esquema, el validador estándar devolvía sugerencias con nombres reales de campos.
- **Cómo se corrigió:** En `src/graphql/seguridad.ts` (`formatearErrorGraphQL`) se eliminan las sugerencias *"Did you mean..."* cuando `NODE_ENV === 'production'`, se suprimen los `stacktrace` y se reemplazan los errores internos no controlados por `"Error interno del servidor"` (`INTERNAL_SERVER_ERROR`).
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-25 y CA-31*) y `tests/dominio-y-validacion.test.ts` (*sanitiza errores internos y oculta sugerencias "Did you mean" en producción*).

---

## Falla 32: Cuerpo de petición (body) sin límite estricto de tamaño

- **Qué es:** Documentos GraphQL o payloads JSON de gran tamaño que saturan el parser de Express o el análisis AST.
- **Cómo se observó en `localhost`:** Peticiones con cuerpos JSON extensos podían consumir memoria y tiempo de parseo en `/graphql`.
- **Cómo se corrigió:** Se configuró un límite explícito de tamaño `express.json({ limit: '100kb' })` en `src/app.ts` antes de procesar las peticiones hacia `/graphql`, rechazando cuerpos mayores con HTTP `413 Payload Too Large`.
- **Test que la cubre:** `tests/seguridad-graphql.test.ts` (*CA-32: rechaza payloads JSON mayores a 100 KB con HTTP 413*).

---

## Continuidad de controles OWASP del TP4 (Fallas 1 a 24)

- **Inyección SQL:** Consultas parametrizadas (`$1`, `$2`, ...) en toda la capa de servicios y en `DataLoader`; PostgreSQL sin puerto publicado al host (`SQLI-04`) y conexión mediante usuario sin privilegios de superusuario.
- **Cross-Site Scripting (XSS):** Construcción de nodos DOM exclusivamente con `document.createElement` y `textContent` en `src/public/js/` (sin `innerHTML`), respaldado por `helmet` (CSP) y verificado en E2E (`tests/e2e/flujos.spec.ts` -> flujo 4).
- **CSRF y transporte:** `csrfPrevention: true` en Apollo Server 4, bloqueo de mutaciones vía `GET /graphql` (`CA-1`) y cookies de sesión con `HttpOnly` y `SameSite=Lax`.
- **Autenticación y RBAC:** Contraseñas hasheadas con `bcryptjs`, mensajes genéricos en `iniciarSesion`, validación de inputs con `Zod` y control estricto de roles en mutaciones administrativas.