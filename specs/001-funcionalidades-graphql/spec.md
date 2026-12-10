# Especificación 001: Funcionalidades Core de la API GraphQL

## Criterios de Aceptación (Dado / Cuando / Entonces)

### F1 — Endpoint único
- **CA-1:** Dado un cliente que envía una mutación por HTTP `GET /graphql?query=mutation...`, cuando el servidor recibe la petición, entonces rechaza la operación (HTTP 405 o `BAD_USER_INPUT`) sin ejecutarla.

### F2 y F3 — Catálogo, detalle y precio del dominio
- **CA-2:** Dado un catálogo con productos activos, cuando se consulta `productos(filtro: { tipo, origen, texto, precioMax })`, entonces devuelve solo productos activos que cumplen los filtros usando SQL parametrizado y con `precio` calculado por `calcularPrecio()`.
- **CA-3:** Dado un `id` inexistente en `producto(id: "99999")`, cuando se ejecuta la query, entonces devuelve `data: { producto: null }` sin errores.

### F4 y F5 — Crear y seguir pedido
- **CA-4:** Dado un input válido con `mesaId` existente (o `null`) y entre 1 y 20 ítems con cantidad entera entre 1 y 20, cuando se ejecuta `crearPedido`, entonces crea el pedido en estado `PENDIENTE`, calcula el `total` usando `calcularPrecio()` y retorna el pedido creado.
- **CA-5:** Dado un `mesaId` inexistente o un `productoId` inexistente o cantidad fuera de rango (0 o 21), cuando se ejecuta `crearPedido`, entonces retorna `errors[0].extensions.code === "BAD_USER_INPUT"`.
- **CA-6:** Dado un usuario anónimo que conoce el `id` de un pedido, cuando consulta `pedido(id)`, entonces obtiene `estado`, `items` y `total`; si el `id` no existe retorna `NOT_FOUND`.

### F6 — Cola de la barra y transiciones de estado
- **CA-7:** Dado un usuario con rol `BARISTA`, `MOZO` o `ADMIN`, cuando consulta `pedidos(estado: PENDIENTE)`, entonces recibe los pedidos filtrados; si es anónimo recibe `UNAUTHENTICATED` y si es `CLIENTE` recibe `FORBIDDEN`.
- **CA-8:** Dado un pedido en estado `PENDIENTE`, cuando el personal avanza su estado siguiendo `PENDIENTE -> EN_PREPARACION -> LISTO -> ENTREGADO` o lo pasa a `CANCELADO` desde `PENDIENTE`, entonces actualiza el estado; cualquier otra transición (incluido repetir el mismo estado o cancelar desde `LISTO`) falla con `BAD_USER_INPUT`.

### F7, F8 y F9 — Reseñas, Sesión y Administración
- **CA-9:** Dado un usuario autenticado que envía `crearResena` con texto de 1 a 500 caracteres y puntaje de 1 a 5, cuando ejecuta la mutación, entonces guarda el texto literal y retorna la reseña; si no hay sesión retorna `UNAUTHENTICATED` y si los datos salen de rango retorna `BAD_USER_INPUT`.
- **CA-10:** Dado un intento de `login` con usuario inexistente o contraseña incorrecta, cuando falla la autenticación, entonces ambos casos devuelven exactamente el mismo mensaje `"Usuario o contraseña incorrectos."` con código `UNAUTHENTICATED`.
- **CA-11:** Dado un usuario `ADMIN`, cuando consulta `usuarios`, `reportePorOrigen(desde, hasta)`, `probarConexion(host)` con host permitido o `cambiarRol` sobre otro usuario, entonces opera correctamente; si intenta cambiar su propio rol o usar un host fuera de lista blanca falla con `BAD_USER_INPUT`, y si no es `ADMIN` falla con `FORBIDDEN`.

### F10 — Prevención de N+1 y autorización en relaciones
- **CA-12:** Dado un listado de 20 pedidos consultados junto con `mesa { numero }` e `items { producto { nombre precio } }`, cuando se resuelve la query, entonces DataLoader agrupa las consultas a PostgreSQL evitando ejecutar una consulta por ítem/mesa.
- **CA-13:** Dado un usuario anónimo o `CLIENTE` que consulta `pedido(id) { mesa { pedidos { id } } }`, cuando intenta resolver `Mesa.pedidos`, entonces el resolver de campo rechaza el acceso con `UNAUTHENTICATED` o `FORBIDDEN`.