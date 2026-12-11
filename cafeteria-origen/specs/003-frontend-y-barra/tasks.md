# Tareas — Etapa 5

- [ ] T1: Crear el módulo `src/public/js/graphql.js` con `consultar(operacion, variables)` y manejo de errores GraphQL.
- [ ] T2: Incorporar `graphql.js` en `index.html` y `admin.html` antes de los scripts correspondientes.
- [ ] T3: Migrar las consultas del catálogo y las operaciones de pedidos de `app.js` a GraphQL.
- [ ] T4: Migrar las operaciones del panel de administración de `admin.js` a GraphQL.
- [ ] T5: Ajustar las selecciones de campos para evitar over-fetching.
- [ ] T6: Verificar el manejo seguro de errores y la conservación del carrito cuando falla `crearPedido`.
- [ ] T7: Crear `barra.html` y su lógica para consultar pedidos pendientes y en preparación en una sola operación.
- [ ] T8: Implementar los botones para avanzar estados y la actualización automática cada 10 segundos.
- [ ] T9: Verificar que ningún archivo JavaScript del frontend, excepto `graphql.js`, ejecute `fetch`.
- [ ] T10: Ejecutar las pruebas y controles correspondientes (`npm test`, `npm run test:seguridad`, `npm run check:security`, `npm run typecheck` y `npm run check:no-any`)