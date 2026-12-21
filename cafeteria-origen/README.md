## VIDEO TRABAJO FINAL: https://drive.google.com/file/d/1tHKjWbiRxB3Uua_IU-lrYnMNpBRoDOIS/view?usp=drive_link


Migración de **Cafetería Origen** (Programación IV, TUP UTN-FRBB) desde REST hacia un endpoint único GraphQL (`POST /graphql`) con **Node.js**, **Express**, **TypeScript** (`"strict": true`), **Apollo Server 4**, **PostgreSQL**, **Zod** y **DataLoader**, conservando el healthcheck en `GET /api/salud` y la subida de imágenes en `POST /api/admin/imagenes`[cite: 6, 7].

---

## 1. Flujo SDD, Agentes y Video

* **Herramienta SDD:** Spec-Kit (`specs/`)
* **Estándares aplicados:** TypeScript estricto (`"strict": true`, sin `any`), validación de entradas con Zod, consultas parametrizadas, reglas de dominio en `services/` (`calcularPrecio()`), mitigaciones de seguridad (fallas 25–32) y flujo TDD (`spec` → `test` en rojo → `feat` en verde → `refactor`)
* **Video de recorrido (3–5 min):** `[Pegar aquí el enlace al video]`.

---

## 2. Levantar el entorno con Docker

Requisitos: **Docker Desktop** (o Docker Engine + Compose v2).

```bash
cd cafeteria-origen
docker compose up -d --build
```

| Qué | Dónde |
|---|---|
| Sitio web | http://localhost:8080 |
| Panel de administración | http://localhost:8080/admin.html |
| API | http://localhost:8080/api |
| Healthcheck | http://localhost:8080/api/salud |

> **Si el puerto 8080 está ocupado** (es muy común en máquinas con varios
> proyectos): `export APP_PORT=8090` (Linux/macOS) o `$env:APP_PORT=8090`
> (PowerShell) antes de `docker compose up -d`.

Otros comandos:

```bash
docker compose ps              # estado de los contenedores
docker compose logs -f app     # logs de la aplicación
docker compose restart app     # reiniciar tras editar código
docker compose down            # bajar los contenedores
docker compose down -v         # bajar TODO y borrar la base (volumen)
```

### Editar código

El código está **montado desde el host** (`./src`, `./tests`, `./scripts`), así que
se edita con el IDE y el contenedor toma los cambios al reiniciar:

```bash
docker compose restart app
```

### Correr los tests

Hay **dos baterías**, y conviene entender la diferencia:

| Comando | Qué mide | Al empezar | Al terminar |
|---|---|---|---|
| `npm test` | **Funcional**: el negocio (catálogo, pedidos, login, reportes) | ✔ en verde | ✔ en verde |
| `npm run test:seguridad` | **Seguridad**: comprueba que las fallas estén corregidas | ✘ en rojo | ✔ en verde |
| `npm run test:todo` | Las dos juntas | — | — |

```bash
docker compose exec app npm test              # tests funcionales
docker compose exec app npm run test:seguridad # batería de seguridad
docker compose exec app npm run test:todo      # todo junto
```

> **La batería funcional** describe el comportamiento del negocio. Debe quedar
> **en verde antes de las correcciones y en verde después** (los helpers ya
> buscan el token anti-CSRF si existe, así que el token no los rompe).
>
> **La batería de seguridad** (`tests/seguridad*.test.ts`) es la que comprueba que
> las vulnerabilidades estén **solucionadas**: al principio falla casi entera,
> porque el proyecto es vulnerable a propósito. Cada test que falla dice **qué
> corregir y en qué archivo**. Es la **rúbrica automática** del práctico.

# Chequeo estricto de tipos TypeScript
npx tsc --noEmit

# Generar tipos desde el esquema SDL
npm run codegen

# Tests unitarios, resolvers, integración HTTP y E2E
npm test

### Correr la checklist de seguridad

```bash
docker compose exec app npm run check:security
npm run test:seguridad
npm run check:security
```

Devuelve **1** mientras queden controles críticos sin cubrir. Es el **análisis
estático** que complementa a la batería: mira el código, no ejecuta ataques.
El objetivo es que termine en `✔` sin que se rompan los tests.

---

## 2. Usuarios de prueba

| Usuario | Contraseña | Rol | Qué sirve para |
|---|---|---|---|
| `admin` | `admin` | admin | Credencial **por defecto** (falla de configuración) |
| `valentina` | `origen2024` | admin | La dueña del negocio |
| `barista` | `cafe123` | barista | Usuario legítimo no administrador |
| `mozo` | `mozo123` | mozo | Personal de sala |
| `cliente` | `cliente` | cliente | Para probar la **escalada de privilegios** |

Las contraseñas están en **texto plano** en la base (falla intencional).

---

## 3. Estructura

```
cafeteria-origen/
├── docker-compose.yml          # app + PostgreSQL + red propia
├── Dockerfile                  # build de la aplicación
├── codegen.ts                  # configuración de GraphQL Codegen
├── tsconfig.json               # TypeScript estricto ("strict": true)
├── AGENTS.md                   # reglas y contexto para agentes de IA
├── README.md                   # guía general, SDL, ejemplos y enlaces
├── SEGURIDAD-GRAPHQL.md        # análisis de fallas 25 a 32 en GraphQL
├── REST-VS-GRAPHQL.md          # comparativa de migración REST vs. GraphQL
├── USO-DE-IA.md                # bitácora crítica de uso de IA
├── specs/                      # especificaciones SDD
├── docs/
│   └── sesiones/               # logs de sesiones con agentes
├── docker/                     # scripts de inicialización de base de datos
├── public/                     # frontend HTML/JS (incluida barra.html y graphql.js)
├── src/
│   ├── app.ts                  # Express + Apollo Server (POST /graphql) + middlewares
│   ├── server.ts               # arranque del servidor y puertos
│   ├── config.ts               # configuración y variables de entorno
│   ├── db.ts                   # pool de conexión a PostgreSQL
│   ├── inicializar.ts          # inicialización y seed de datos
│   ├── middleware/             # sesión, errores y seguridad HTTP
│   ├── services/               # reglas de negocio y dominio (calcularPrecio(), etc.)
│   └── graphql/
│       ├── schema.graphql      # contrato SDL (fuente de verdad)
│       ├── contexto.ts         # sesión de usuario y loaders por petición
│       ├── loaders.ts          # DataLoaders para evitar N+1
│       ├── seguridad.ts        # límites (profundidad, alias, complejidad) y formatError
│       ├── generated/          # tipos generados por codegen
│       └── resolvers/          # resolvers por tipo (Query, Mutation, Producto, Pedido, etc.)
└── tests/                      # tests unitarios, resolvers, integración, seguridad y E2E
```

---

## 4. API GraphQL (`POST /graphql`)

Toda la API del negocio opera sobre el endpoint único `POST /graphql` (rechazando mutaciones por `GET`), conservando únicamente `GET /api/salud` (healthcheck) y `POST /api/admin/imagenes` (subida de archivos).

### Esquema SDL final (`src/graphql/schema.graphql`)

```graphql
enum TipoProducto {
  EXPRESO
  FILTRADO
  PASTELERIA
}

enum EstadoPedido {
  PENDIENTE
  EN_PREPARACION
  LISTO
  ENTREGADO
  CANCELADO
}

enum Rol {
  ADMIN
  BARISTA
  MOZO
  CLIENTE
}

type Variedad {
  nombre: String!
  descripcion: String!
}

type Producto {
  id: ID!
  tipo: TipoProducto!
  nombre: String!
  tamanio: String
  gramosCafe: Int
  variedad: Variedad
  precio: Int!
}

type ItemPedido {
  producto: Producto!
  cantidad: Int!
  subtotal: Int!
}

type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido): [Pedido!]!
}

type Pedido {
  id: ID!
  mesa: Mesa
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String!
}

type Resena {
  id: ID!
  autor: String!
  texto: String!
  puntaje: Int!
  creadaEn: String!
}

type Usuario {
  id: ID!
  usuario: String!
  rol: Rol!
}

type ReporteOrigen {
  origen: String!
  unidades: Int!
  facturado: Int!
}

input FiltroProductos {
  tipo: TipoProducto
  origen: String
  texto: String
  precioMax: Int
}

input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

input NuevoPedidoInput {
  mesaId: Int
  items: [ItemPedidoInput!]!
}

type Query {
  productos(filtro: FiltroProductos): [Producto!]!
  producto(id: ID!): Producto
  pedido(id: ID!): Pedido
  pedidos(mesaId: Int, estado: EstadoPedido): [Pedido!]!
  resenas: [Resena!]!
  reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]!
  usuarios: [Usuario!]!
  yo: Usuario
}

type Mutation {
  login(usuario: String!, contrasena: String!): Usuario!
  logout: Boolean!
  crearPedido(input: NuevoPedidoInput!): Pedido!
  cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!
  crearResena(texto: String!, puntaje: Int!): Resena!
  cambiarRol(usuarioId: ID!, rol: Rol!): Usuario!
  probarConexion(host: String!): Boolean!
}
```

### Ejemplos de operaciones

#### 1. Consultar catálogo con filtros (`Query`)

```graphql
query ObtenerProductos($filtro: FiltroProductos) {
  productos(filtro: $filtro) {
    id
    nombre
    tipo
    precio
    variedad {
      nombre
      descripcion
    }
  }
}
```

#### 2. Consultar cola de pedidos para la barra (`Query`)

```graphql
query PedidosBarra($estado: EstadoPedido) {
  pedidos(estado: $estado) {
    id
    estado
    total
    creadoEn
    mesa {
      id
      numero
    }
    items {
      cantidad
      subtotal
      producto {
        id
        nombre
      }
    }
  }
}
```

#### 3. Crear un pedido (`Mutation`)

```graphql
mutation CrearPedido($input: NuevoPedidoInput!) {
  crearPedido(input: $input) {
    id
    estado
    total
    items {
      cantidad
      subtotal
      producto {
        id
        nombre
      }
    }
  }
}
```

#### 4. Avanzar estado de un pedido (`Mutation`)

```graphql
mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) {
  cambiarEstadoPedido(id: $id, estado: $estado) {
    id
    estado
  }
}
```

### Reglas de negocio

`total de un pedido = Σ (calcularPrecio(producto) × cantidad)`
`calcularPrecio = gramos × precioPorGramo + precioBase`

Precio por gramo: Brasil 140 · Colombia 180 · Etiopía 240.
Precio base: espresso 2500 · filtrado 3200 · muffin 2500 · torta 4200.

El catálogo son **20 productos**: 9 espressos + 9 filtrados + 2 de pastelería.

---

## 5. Seguridad en GraphQL (Fallas 1–24 y 25–32)

Sobre la base endurecida del TP4 (mitigaciones de las fallas **1 a 24** y verificaciones de `npm run test:seguridad` / `npm run check:security`), la migración a GraphQL incorpora y valida las **fallas 25 a 32** (introspección en producción, abuso de alias, profundidad máxima de consulta, complejidad/costo, límite de batching, autorización por campo, sugerencias de esquema y límite de tamaño de body)

El detalle técnico de cada vulnerabilidad, cómo se observó en `localhost`, cómo se corrigió y qué tests la cubren está documentado en [SEGURIDAD-GRAPHQL.md](./SEGURIDAD-GRAPHQL.md)

---

## 6. Flujo de trabajo, comparativa y uso de IA

El desarrollo de la etapa GraphQL se trabajó bajo el flujo **SDD → TDD** con TypeScript estricto (`"strict": true`, sin `any`), validación con Zod, DataLoader para evitar `$N+1$` y reglas de negocio en `services/`

* **Comparativa de migración:** análisis de caché HTTP, códigos de estado, subida de archivos y peticiones en DevTools antes vs. después en [REST-VS-GRAPHQL.md](./REST-VS-GRAPHQL.md)[cite: 10].
* **Bitácora de agentes:** registro crítico de errores detectados y corregidos sobre propuestas de IA (incluyendo fallas 25–32) en [USO-DE-IA.md](./USO-DE-IA.md)[cite: 10].
* **Especificaciones y sesiones:** especificaciones SDD y logs de trabajo en `specs/` y `docs/sesiones/`.

---

## 6. Reglas de la práctica

El apunte es explícito: **se observa y se defiende, no se automatiza**.

- Todo se hace **contra la instalación local** (`localhost`). Nunca contra sistemas ajenos.
- **No se escriben scripts que automatiquen ataques** (ni de fuerza bruta, ni de CSRF).
  La observación es manual, desde la interfaz.
- Cada práctica va acompañada de una **reflexión**: ¿qué habría que cambiar en un
  proyecto real para que esto no pasara?

---

## 7. Entregables del alumno

Copiar el link del repositorio en [`Documento de Google Sheet`](https://docs.google.com/spreadsheets/d/1pDqMmQXn5BgECrv8xF_jXD2uE_Iyz9xq38HmnOxnvBU/edit?gid=0#gid=0)
