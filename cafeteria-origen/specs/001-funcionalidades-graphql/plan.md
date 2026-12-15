# Plan Técnico 

1. **Capa de Servicios (`src/services/reportes.service.ts` y `pedidos.service.ts`):**
   - Agregar `ventasPorOrigen(desde?: string, hasta?: string)` en `reportes.service.ts` para agrupar ventas por `variedad` (con fallback a `'Sin origen'`) filtrando opcionalmente por rango de fechas `creado_en` mediante SQL parametrizado.
   - Agregar `existeMesa(mesaId: number)` o consulta parametrizada en `loaders.ts` / `pedidos.service.ts` para validar existencia de mesa antes de `crearPedido`.
2. **DataLoaders (`src/graphql/loaders.ts`):**
   - Incorporar `mesaPorId: DataLoader<number, { id: number; numero: number } | null>` para resolver `Pedido.mesa` en lote.
3. **Resolvers (`query.ts`, `mutation.ts`, `pedido.ts`, `mesa.ts`):**
   - `mutation.ts`: validar existencia de `mesaId` en `crearPedido`; prohibir transiciones idempotentes (`actual === siguiente`) en `cambiarEstadoPedido`.
   - `query.ts`: conectar `reportePorOrigen` con `reportesService.ventasPorOrigen(desde, hasta)`.
   - `pedido.ts`: resolver `Pedido.mesa` usando `context.loaders.mesaPorId.load(...)`.
   - `mesa.ts`: exigir rol `['ADMIN', 'BARISTA', 'MOZO']` en `Mesa.pedidos` (mitigación Falla 30).
4. **Servidor (`src/app.ts`):**
   - Bloquear operaciones `mutation` enviadas vía `GET /graphql`.