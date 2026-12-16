# Especificación SDD 004 — Pruebas End-to-End (Playwright) y Verificación de Red

## Criterios de Aceptación

### CA-E2E-1: Catálogo público, creación de pedido y seguimiento
- **Dado** un cliente anónimo que ingresa a `http://localhost:8080/`.
- **Cuando** visualiza el catálogo de productos, arma un pedido con al menos 1 producto y una mesa, y lo envía.
- **Entonces** el pedido se crea mediante `POST /graphql`, se muestra el identificador/número de pedido en pantalla y se puede consultar su estado actual (`PENDIENTE`).

### CA-E2E-2: Cola de barra en tiempo real (`barra.html`) y cambio de estado
- **Dado** un pedido en estado `PENDIENTE` y un usuario autenticado con rol `BARISTA` o `ADMIN`.
- **Cuando** accede a `/barra.html`, avanza el pedido a `EN_PREPARACION` ("Comenzar preparación") y luego a `LISTO` ("Marcar como listo").
- **Entonces** la interfaz actualiza las columnas de la cola sin recargar la página y persiste los estados en PostgreSQL vía GraphQL.

### CA-E2E-3: Seguridad y control de acceso en Panel de Administración (`admin.html`)
- **Dado** un visitante sin sesión iniciada (o con rol `CLIENTE`).
- **Cuando** intenta acceder a `/admin.html` o ejecutar acciones administrativas.
- **Entonces** el sistema bloquea el acceso (mantiene visible el formulario de login / oculta el panel o muestra error de permisos) y solo habilita la gestión tras iniciar sesión como `ADMIN`.

### CA-E2E-4: Auditoría de tráfico de red (Cero endpoints REST legados)
- **Dado** el recorrido completo por `/`, `/barra.html` y `/admin.html` interceptado con `page.on('request', ...)`.
- **Cuando** se inspeccionan todas las peticiones XHR/fetch realizadas por el navegador.
- **Entonces** **ninguna** petición apunta a rutas REST legadas (`/api/productos`, `/api/pedidos`, `/api/login`, `/api/logout`, `/api/usuarios`, `/api/reportes`). Las únicas rutas de API permitidas son `POST /graphql` (y `POST /api/admin/imagenes` solo si se sube una imagen).

### CA-E2E-5: Regla de módulo único HTTP en el frontend (`public/js/`)
- **Dado** todos los archivos JavaScript en `src/public/js/`.
- **Cuando** se verifica el uso de `fetch(...)`.
- **Entonces** `src/public/js/graphql.js` es el **único** archivo autorizado a invocar `fetch`.