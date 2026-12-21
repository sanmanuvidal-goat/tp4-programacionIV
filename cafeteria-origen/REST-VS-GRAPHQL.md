# Comparativa: REST (TP4) vs. GraphQL — Cafetería Origen

La migración de **Cafetería Origen** desde una API REST hacia un endpoint único en **`POST /graphql`** (Apollo Server 4 + Express + PostgreSQL + DataLoader) simplificó el consumo desde el frontend y redujo el over-fetching, incorporando controles específicos sobre el árbol sintáctico (AST) de cada consulta.

---

## Tabla comparativa

| Aspecto | REST (TP4) | GraphQL (`POST /graphql`) |
| :--- | :--- | :--- |
| **Superficie de endpoints** | Múltiples rutas (`/api/productos`, `/api/pedidos`, `/api/resenas`, `/api/reportes/...`, `/api/admin/...`). | Endpoint único `POST /graphql` gobernado por un esquema tipado (`src/graphql/schema.graphql`). |
| **Caché HTTP** | Aprovecha nativamente `GET` y encabezados HTTP estándar (`Cache-Control`, `ETag`) por recurso y URL. | Al concentrarse en `POST /graphql`, la caché HTTP tradicional es menos directa; se compensa con consultas nombradas, `DataLoader` por petición y estado en cliente. |
| **Códigos de estado** | Usa códigos HTTP variados según el resultado (`200`, `201`, `400`, `401`, `403`, `404`, `500`). | Los errores de dominio/validación responden con `HTTP 200` y detalle en `errors[]` con `extensions.code` (`BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `TOO_MANY_REQUESTS`), salvo rechazos de transporte (`400` batching, `413` payload > 100 KB). |
| **Problema $N+1$** | Requería joins manuales por endpoint o múltiples peticiones sucesivas desde el cliente. | Resuelto por request mediante `DataLoader` (`productoPorId`, `itemsPorPedidoId`, `pedidosPorMesa`), ejecutando ≤ 6 queries SQL para resolver 20 pedidos con mesa e ítems (`CA-12`). |
| **Subida de archivos** | Directa mediante `multipart/form-data` en `POST /api/admin/imagenes`. | Menos natural en payloads JSON estándar de GraphQL; se conservó `POST /api/admin/imagenes` en REST para la carga de imágenes. |

---

## Ventajas y desventajas de la migración

- **Ventajas:**
  - **Menos peticiones y ausencia de over-fetching:** vistas como la cola de la barra (`barra.html`) o el panel administrativo (`admin.html`) obtienen en una única operación exactamente los campos que renderizan, sin concatenar endpoints ni descargar columnas innecesarias.
  - **Contrato tipado único:** `src/graphql/schema.graphql` actúa como fuente de verdad para generar tipos de TypeScript (`npm run codegen`) y validar entradas con `Zod`, verificando cero usos de `any` mediante `npm run check:no-any`.
  - **Gobernanza centralizada de consultas:** permite acotar profundidad, alias y complejidad desde el servidor antes de ejecutar resolvers.

- **Desventajas y cuidados:**
  - **Mayor superficie de abuso en consultas:** exige reglas explícitas contra introspección en producción, alias excesivos, anidamiento profundo, alto costo, batching por array y payloads sobredimensionados.
  - **Manejo de errores en el cliente:** un `200 OK` puede contener `errors[]`, por lo que `window.consultar` (`src/public/js/graphql.js`) inspecciona siempre `respuesta.errors` antes de devolver `respuesta.data`.
  - **Convivencia con REST:** la subida de archivos se mantiene en `POST /api/admin/imagenes` y el healthcheck en `GET /api/salud`.

---

## Medición en DevTools (Network — Fetch/XHR)

Mediciones tomadas en Chrome DevTools (`Disable cache` activo) sobre `http://localhost:8080`:

| Escenario medido | Peticiones en GraphQL (`POST /graphql`) | Transferencia / Tiempo | Comparativa vs. arquitectura REST (TP4) |
| :--- | :--- | :--- | :--- |
| Carga inicial de catálogo y reseñas (`/`) | 2 (`ObtenerProductos`, `ObtenerResenas`) | `[completar KB]` / `[completar ms]` | En REST requería `GET /api/productos` y `GET /api/resenas` devolviendo todos los atributos de tabla sin selección de campos. |
| Filtrado combinado (`EXPRESO` + `Colombia`) | 1 (`ObtenerProductos` con variables) | `[completar KB]` / `[completar ms]` | Devuelve únicamente los 8 campos necesarios para pintar las tarjetas del catálogo. |
| Carga inicial de panel admin (`/admin.html`) | 1 (`DatosPanelAdmin`) | `[completar KB]` / `[completar ms]` | Agrupa `yo`, `pedidos`, `productos`, `reportePorOrigen` y `usuarios` en un único roundtrip HTTP en lugar de 5 endpoints REST separados. |