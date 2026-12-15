# Comparativa: REST (TP4) vs. GraphQL — Cafetería Origen

La migración de **Cafetería Origen** desde una API REST hacia un endpoint único en **`POST /graphql`** (Apollo Server 4 + Express + PostgreSQL + DataLoader) simplificó el consumo desde el frontend y redujo el over-fetching, pero introdujo matices operativos que conviene tener claros.

---

## Tabla comparativa

| Aspecto | REST (TP4) | GraphQL (`POST /graphql`) |
| :--- | :--- | :--- |
| **Caché HTTP** | Aprovecha nativamente `GET` y encabezados HTTP estándar (`Cache-Control`, `ETag`) por recurso y URL. | Al concentrarse en `POST /graphql`, la caché HTTP tradicional es menos directa; se compensa con consultas nombradas, DataLoader por petición y caché del cliente/aplicación. |
| **Códigos de estado** | Usa códigos HTTP variados según el resultado (`200`, `201`, `400`, `401`, `403`, `404`, `500`). | Los errores esperados de GraphQL suelen responder con `HTTP 200` y detalle en `errors[]` con `extensions.code` (`BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `TOO_MANY_REQUESTS`), salvo rechazos de transporte/límites. |
| **Subida de archivos** | Directa y estándar mediante `multipart/form-data` en `POST /api/admin/imagenes` (conservada como única ruta REST). | Menos natural en payloads JSON estándar de GraphQL; en el proyecto se mantuvo `POST /api/admin/imagenes` en REST para la subida de imágenes. |
| **Consultas de pedidos (DevTools)** | Requería múltiples llamadas REST separadas para obtener el pedido, su mesa y el detalle/producto de cada ítem, o traía campos innecesarios. | Resuelve pedido, mesa e ítems en una sola operación (`POST /graphql`) pidiendo solo los campos necesarios y evitando `$N+1$` mediante DataLoader. |

---

## Ventajas y desventajas de la migración

* **Ventajas:**
  * **Menos peticiones y menos over-fetching:** en vistas como la cola de la barra (`barra.html`) o el catálogo, el cliente obtiene en una consulta exactamente los datos requeridos sin concatenar múltiples endpoints ni descargar campos sobrantes.
  * **Contrato tipado único:** `src/graphql/schema.graphql` actúa como fuente de verdad para generar tipos de TypeScript (`npm run codegen`) y validar entradas con Zod.
  * **Control de consultas y lotes:** permite acotar profundidad, alias y complejidad desde el servidor antes de ejecutar resolvers.

* **Desventajas y cuidados:**
  * **Mayor superficie de abuso en consultas:** requiere reglas explícitas contra introspección en producción, alias excesivos, anidamiento profundo, alto costo, batching sin límite y payloads grandes.
  * **Observabilidad y errores:** un `200 OK` puede contener `errors[]`, por lo que el frontend debe revisar siempre `respuesta.errors` y el backend debe sanitizar mensajes sin filtrar stack traces.
  * **Convivencia con REST:** los archivos siguen gestionándose por `POST /api/admin/imagenes` y el healthcheck por `GET /api/salud`.

> **Medición en DevTools (antes vs. después):** completá acá los valores exactos observados en la pestaña *Network* de tu navegador (cantidad de requests y transferencia total al cargar/actualizar pedidos en REST vs. `POST /graphql` en la app actual).