# Plan Técnico — Migración del Frontend y Cola de la Barra (Etapa 5)

1. Crear `src/public/js/graphql.js` como único módulo autorizado para ejecutar `fetch` hacia `/graphql`, exportando `consultar(operacion, variables)`. Debe enviar credenciales, detectar errores HTTP y revisar siempre `respuesta.errors`, incluso con HTTP 200.
2. Adaptar `src/public/index.html` y `src/public/admin.html` para cargar `graphql.js` antes de sus respectivos scripts.
3. Migrar las operaciones de `src/public/js/app.js` y `src/public/js/admin.js` a consultas y mutations GraphQL nombradas, pasando todos los parámetros mediante variables.
4. Ajustar las selecciones de campos para evitar over-fetching: el menú no debe solicitar `gramosCafe` y el listado general de pedidos no debe solicitar `items`.
5. Garantizar que los errores se muestren mediante `textContent` y que el carrito se conserve cuando falle `crearPedido`.
6. Crear `src/public/barra.html` y su lógica JavaScript. Consultar en una única operación GraphQL los pedidos `PENDIENTE` y `EN_PREPARACION`, utilizando alias si es necesario, incluyendo mesa e ítems.
7. Implementar el avance de estados mediante `cambiarEstadoPedido` y la actualización automática de la cola cada 10 segundos.
8. Verificar el funcionamiento del frontend y ejecutar las pruebas y controles del proyecto.