# Especificación 003 — Migración del Frontend y Cola de la Barra

## Objetivo

Migrar las operaciones del frontend desde REST hacia GraphQL, centralizar las comunicaciones HTTP y agregar una pantalla para gestionar los pedidos desde la barra.

## Criterios de aceptación

- **CA-1 (Cliente GraphQL):** Dado el frontend, cuando cualquier archivo necesite comunicarse con el servidor, entonces utiliza `consultar(operacion, variables)` desde `public/js/graphql.js`. Ningún otro archivo JavaScript ejecuta `fetch` directamente.
- **CA-2 (Operaciones nombradas):** Dada una operación GraphQL, cuando se envía al servidor, entonces tiene un nombre y utiliza variables para todos sus parámetros, sin concatenar valores en el texto de la operación.
- **CA-3 (Campos necesarios):** Dada la consulta del menú o el listado general de pedidos, cuando se solicitan datos, entonces se recuperan únicamente los campos necesarios para esa vista. El menú no solicita `gramosCafe` y el listado general no solicita `items`.
- **CA-4 (Errores GraphQL):** Dada una respuesta GraphQL con `errors`, incluso con HTTP 200, cuando se procesa, entonces los errores se detectan y se muestran de forma segura mediante `textContent`.
- **CA-5 (Conservación del carrito):** Dado un carrito con productos, cuando falla la mutación `crearPedido`, entonces el carrito y el estado de la pantalla se conservan.
- **CA-6 (Cola de barra):** Dada la pantalla `barra.html`, cuando se carga, entonces consulta en una única operación los pedidos en estado `PENDIENTE` y `EN_PREPARACION`, incluyendo sus ítems y la mesa.
- **CA-7 (Avance de pedidos):** Dado un pedido visible en la barra, cuando el usuario solicita avanzar su estado, entonces se ejecuta `cambiarEstadoPedido` y se actualiza la vista según el resultado.
- **CA-8 (Actualización automática):** Dada la pantalla de barra abierta, cuando transcurren 10 segundos, entonces se actualiza la lista de pedidos.
- **CA-9 (Seguridad de renderizado):** Dado un mensaje de error o dato proveniente del servidor, cuando se muestra en pantalla, entonces se renderiza como texto y no como HTML ejecutable.

## Fuera de alcance

- Migración opcional del menú de mesa React.
- Cambios en las reglas de negocio o en las defensas de seguridad del backend GraphQL.