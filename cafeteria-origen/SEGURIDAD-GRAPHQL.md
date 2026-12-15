# Seguridad GraphQL — Cafetería Origen (Fallas 25 a 32)

Este documento detalla el análisis y la mitigación de las vulnerabilidades específicas de GraphQL (fallas **25 a 32**) incorporadas sobre las defensas del TP4 en **Cafetería Origen**.

---

## Falla 25: Introspección abierta en producción

* **Qué es:** Exposición del esquema completo (`__schema`, `__type`) y consultas de introspección en entornos productivos, facilitando el reconocimiento de tipos, consultas y mutaciones administrativas.
* **Cómo se observó en `localhost`:** Con Apollo Server habilitado por defecto sin restringir según `NODE_ENV`, consultas de introspección sobre `http://localhost:8080/graphql` podían inspeccionar el contrato SDL completo.
* **Cómo se corrigió:** Se condiciona `introspection` a `process.env.NODE_ENV !== 'production'` (desactivada en producción) y se mantiene deshabilitada la interfaz interactiva/sandbox en producción al servir únicamente el endpoint en `POST /graphql`.
* **Test que la cubre:** Pruebas de integración / seguridad verificando que con `NODE_ENV=production` las consultas de introspección sean rechazadas.

---

## Falla 26: Abuso de alias (batching por alias / evasión de rate limit)

* **Qué es:** Envío de múltiples campos o mutaciones (como `login`) con distintos alias dentro de una sola petición HTTP para multiplicar operaciones en un único request y eludir controles por petición.
* **Cómo se observó en `localhost`:** Al enviar una consulta con más de 15 alias sobre `POST /graphql` en `http://localhost:8080/graphql`, se podían agrupar múltiples selecciones en una sola llamada.
* **Cómo se corrigió:** Se implementó el conteo de alias en `src/graphql/seguridad.ts` (`MAX_ALIAS_OPERACION = 15`) dentro de la regla de validación `reglaLimitesConsulta`, devolviendo error `TOO_MANY_REQUESTS` antes de ejecutar los resolvers, y aplicando rate limit por intento de autenticación.
* **Test que la cubre:** Pruebas de validación/seguridad enviando > 15 alias y verificando el rechazo con código `TOO_MANY_REQUESTS`.

---

## Falla 27: Consultas profundas (anidamiento cíclico / DoS)

* **Qué es:** Consultas con demasiados niveles de anidamiento entre entidades relacionadas (por ejemplo `pedido -> mesa -> pedidos -> mesa ...`) que generan explosión combinatoria y sobrecarga en base de datos.
* **Cómo se observó en `localhost`:** Consultas anidadas de profundidad superior a 6 niveles sobre `POST /graphql` recorrían relaciones en cascada.
* **Cómo se corrigió:** Se fijó `MAX_PROFUNDIDAD_CONSULTA = 6` en `src/graphql/seguridad.ts` y se validó la profundidad máxima del AST de la operación activa en `reglaLimitesConsulta`, rechazando consultas que superen 6 niveles con `BAD_USER_INPUT`.
* **Test que la cubre:** Tests de seguridad/validación con consultas de profundidad > 6 confirmando el bloqueo previo a la ejecución de resolvers.

---

## Falla 28: Consultas costosas (agotamiento de CPU/memoria)

* **Qué es:** Operaciones que solicitan múltiples colecciones y subselecciones pesadas en una sola consulta, elevando el costo de resolución y transferencia.
* **Cómo se observó en `localhost`:** Consultas combinando múltiples alias de `pedidos` con `items` y `producto { variedad { ... } }` acumulaban un alto costo de ejecución en una única petición.
* **Cómo se corrigió:** Se definió `MAX_COMPLEJIDAD_OPERACION = 200` en `src/graphql/seguridad.ts` calculando el costo ponderado de campos y multiplicadores por subselección dentro de `reglaLimitesConsulta`, bloqueando operaciones que excedan el umbral con `TOO_MANY_REQUESTS`.
* **Test que la cubre:** Tests de seguridad/validación con consultas de costo > 200 verificando el rechazo con `TOO_MANY_REQUESTS`.

---

## Falla 29: Batching sin límite en el payload HTTP

* **Qué es:** Envío de un arreglo JSON con decenas o cientos de operaciones GraphQL en un único `POST /graphql` para saturar el servidor o evadir límites por request.
* **Cómo se observó en `localhost`:** Enviar un array de múltiples operaciones en `POST /graphql` sin control de batching permitía procesar lotes grandes en una sola llamada.
* **Cómo se corrigió:** Se restringe el batching de operaciones en el middleware/configuración de `/graphql` (rechazando arrays o limitando estrictamente el lote a un máximo de 5 operaciones por petición).
* **Test que la cubre:** Test de integración HTTP (Supertest) enviando un lote de operaciones superior al límite permitido y verificando el rechazo.

---

## Falla 30: Autorización por campo (acceso vía relaciones anidadas)

* **Qué es:** Proteger únicamente los resolvers raíz (`Query`/`Mutation`) pero dejar expuestos campos o relaciones sensibles cuando se alcanzan desde otro tipo del grafo.
* **Cómo se observó en `localhost`:** Consultar campos sensibles sin la sesión o rol requerido podía intentar atravesar relaciones si solo se validaba el acceso en el punto de entrada principal.
* **Cómo se corrigió:** Se verifica la sesión y el rol del usuario (`req.session` / contexto) tanto en los resolvers raíz como en los resolvers de campos y relaciones sensibles, lanzando `UNAUTHENTICATED` o `FORBIDDEN` según corresponda.
* **Test que la cubre:** Tests de resolvers (`server.executeOperation`) probando contextos anónimo, cliente, barista y admin sobre operaciones y campos protegidos.

---

## Falla 31: Sugerencias de esquema en mensajes de error

* **Qué es:** Mensajes automáticos del tipo *"Did you mean ...?"* o *"¿Quisiste decir ...?"* al escribir mal un campo o mutación, filtrando nombres de operaciones restringidas o internas.
* **Cómo se observó en `localhost`:** Al enviar un nombre de campo o mutación inexistente similar a otro del esquema, el validador estándar podía sugerir nombres válidos del schema.
* **Cómo se corrigió:** Se desactivan las sugerencias de campos/operaciones en validación/formateo para producción y se normalizan los errores mediante `formatearErrorGraphQL` en `src/graphql/seguridad.ts`.
* **Test que la cubre:** Tests de seguridad/integración verificando que consultas con nombres inexistentes no revelen sugerencias de campos sensibles.

---

## Falla 32: Cuerpo de petición (body) sin límite estricto de tamaño

* **Qué es:** Documentos GraphQL o payloads JSON de gran tamaño que saturan el parser de Express o el análisis de consultas.
* **Cómo se observó en `localhost`:** Peticiones con cuerpos JSON extensos podían consumir memoria y tiempo de parseo en `/graphql`.
* **Cómo se corrigió:** Se configuró un límite explícito de tamaño en `express.json({ limit: '100kb' })` (ajustado según el requisito de body máximo) antes de procesar las peticiones en `src/app.ts`.
* **Test que la cubre:** Test de integración HTTP (Supertest) enviando un payload superior al límite configurado y verificando el rechazo HTTP correspondiente.