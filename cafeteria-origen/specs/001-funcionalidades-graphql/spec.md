# Especificación 001 — Migración API Core a GraphQL (F1–F10)

## Criterios de Aceptación (Dado / Cuando / Entonces)
- **CA-1 (Transporte):** Dado el endpoint `/graphql`, cuando se envía una `mutation` vía HTTP `GET`, entonces se rechaza con estado >= 400 (`BAD_USER_INPUT`).
- **CA-2 (Catálogo):** Dado el catálogo activo, cuando se consulta `productos(filtro)`, entonces retorna solo productos activos con precio calculado por el servicio de dominio.
- **CA-3 (Detalle producto):** Dado un `id` inexistente, cuando se consulta `producto(id)`, entonces retorna `null` sin errores.
- **CA-4 (Crear pedido):** Dado un `NuevoPedidoInput` válido, cuando se ejecuta `crearPedido`, entonces persiste el pedido en estado `PENDIENTE` y calcula totales desde base de datos.
- **CA-5 (Validación pedido):** Dado un `mesaId` inexistente o cantidades inválidas, cuando se ejecuta `crearPedido`, entonces falla con `extensions.code = "BAD_USER_INPUT"`.
- **CA-6 (Seguimiento público):** Dado un pedido creado, cuando un cliente anónimo consulta `pedido(id)`, entonces obtiene estado, ítems y total.
- **CA-7 (Autorización barra):** Dado un usuario sin rol `BARISTA` o `ADMIN`, cuando consulta `pedidos` o ejecuta `cambiarEstadoPedido`, entonces falla con `UNAUTHENTICATED` o `FORBIDDEN`.
- **CA-8 (Máquina de estados):** Dado un pedido en estado `PENDIENTE`, cuando se intenta pasar directo a `LISTO` o repetir estado actual, entonces falla con `BAD_USER_INPUT`.
- **CA-9 (Reseñas):** Dado un cliente autenticado y texto/puntaje válidos (1..5), cuando ejecuta `crearResena`, entonces crea la reseña y la expone en `resenas`.
- **CA-10 (Autenticación):** Dado credenciales inválidas (usuario inexistente o clave errónea), cuando ejecuta `login`, entonces devuelve exactamente el mismo mensaje genérico (`UNAUTHENTICATED`).
- **CA-11 (Administración):** Dado un `ADMIN`, cuando ejecuta `reportePorOrigen` o `cambiarRol`, entonces opera correctamente y bloquea que un admin cambie su propio rol (`BAD_USER_INPUT`).
- **CA-12 (Performance N+1):** Dado 20 pedidos con mesa e ítems, cuando se consulta `pedidos { mesa { numero } items { producto { nombre } } }`, entonces se resuelve con <= 6 consultas SQL mediante `DataLoader`.
- **CA-13 (Seguridad en relaciones):** Dado un cliente anónimo que consulta `pedido(id) { mesa { pedidos { id } } }`, entonces `Mesa.pedidos` falla con `UNAUTHENTICATED`.