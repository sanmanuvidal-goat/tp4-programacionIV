import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app, { configurarGraphQL } from '../src/app';
import * as db from '../src/db';
import { inicializarBase } from '../src/inicializar';

describe('Etapa 3 — Funcionalidades Core API GraphQL (SDD/TDD)', () => {
  beforeAll(async () => {
    await inicializarBase();
    await configurarGraphQL(app);

    const hashAdmin = await bcrypt.hash('AdminPass2026!', 10);
    const hashBarista = await bcrypt.hash('BaristaPass2026!', 10);

    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ('test_admin', $1, 'admin', 'Admin Test'),
              ('test_barista', $2, 'barista', 'Barista Test')
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = EXCLUDED.rol`,
      [hashAdmin, hashBarista],
    );
  });

  beforeEach(async () => {
    await db.query('DELETE FROM pedido_items');
    await db.query('DELETE FROM pedidos');
    await db.query('DELETE FROM comentarios');
  });

  afterAll(async () => {
    await db.query("DELETE FROM usuarios WHERE username IN ('test_admin', 'test_barista')");
    await db.pool.end();
  });

  it('CA-1: rechaza mutaciones enviadas por HTTP GET /graphql', async () => {
    const query = encodeURIComponent('mutation { logout }');
    const res = await request(app).get(`/graphql?query=${query}`);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('CA-2 y CA-3: filtra productos activos con precio de dominio y devuelve null si id no existe', async () => {
    const resLista = await request(app)
      .post('/graphql')
      .send({
        query: `
          query FiltrarProductos($filtro: FiltroProductos) {
            productos(filtro: $filtro) {
              id
              nombre
              tipo
              precio
            }
          }
        `,
        variables: { filtro: { tipo: 'EXPRESO', origen: 'Colombia' } },
      });

    expect(resLista.status).toBe(200);
    expect(resLista.body.errors).toBeUndefined();
    expect(resLista.body.data.productos.length).toBeGreaterThan(0);
    expect(resLista.body.data.productos[0].precio).toBeGreaterThan(0);

    const resNull = await request(app)
      .post('/graphql')
      .send({
        query: `query BuscarProducto($id: ID!) { producto(id: $id) { id } }`,
        variables: { id: '999999' },
      });

    expect(resNull.status).toBe(200);
    expect(resNull.body.errors).toBeUndefined();
    expect(resNull.body.data.producto).toBeNull();
  });

  it('CA-4, CA-5 y CA-6: crea pedido válido, rechaza mesa inexistente con BAD_USER_INPUT y permite seguimiento anónimo', async () => {
    const prodRes = await db.query<{ id: number }>('SELECT id FROM productos WHERE activo = true LIMIT 1');
    const productoId = String(prodRes.rows[0].id);

    // Mesa inexistente -> BAD_USER_INPUT (CA-5)
    const resMesaInvalida = await request(app)
      .post('/graphql')
      .send({
        query: `
          mutation CrearPedido($input: NuevoPedidoInput!) {
            crearPedido(input: $input) { id }
          }
        `,
        variables: {
          input: { mesaId: 99999, items: [{ productoId, cantidad: 1 }] },
        },
      });

    expect(resMesaInvalida.body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');

    // Pedido válido sin mesa (para retirar en barra) -> CA-4
    const resCreado = await request(app)
      .post('/graphql')
      .send({
        query: `
          mutation CrearPedido($input: NuevoPedidoInput!) {
            crearPedido(input: $input) {
              id
              estado
              total
              items { cantidad subtotal producto { nombre } }
            }
          }
        `,
        variables: {
          input: { mesaId: null, items: [{ productoId, cantidad: 2 }] },
        },
      });

    expect(resCreado.body.errors).toBeUndefined();
    const pedidoId = resCreado.body.data.crearPedido.id;
    expect(resCreado.body.data.crearPedido.estado).toBe('PENDIENTE');

    // Seguimiento anónimo -> CA-6
    const resSeguir = await request(app)
      .post('/graphql')
      .send({
        query: `query SeguirPedido($id: ID!) { pedido(id: $id) { id estado total } }`,
        variables: { id: pedidoId },
      });

    expect(resSeguir.body.errors).toBeUndefined();
    expect(resSeguir.body.data.pedido.id).toBe(pedidoId);
  });

  it('CA-7, CA-8 y CA-13: controla roles en cola de barra, bloquea transiciones inválidas y protege Mesa.pedidos', async () => {
    const prodRes = await db.query<{ id: number }>('SELECT id FROM productos WHERE activo = true LIMIT 1');
    const productoId = String(prodRes.rows[0].id);

    const resPedido = await request(app)
      .post('/graphql')
      .send({
        query: `mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { id } }`,
        variables: { input: { mesaId: 1, items: [{ productoId, cantidad: 1 }] } },
      });
    const pedidoId = resPedido.body.data.crearPedido.id;

    // Anónimo no puede acceder a Mesa.pedidos desde pedido público (CA-13)
    const resRelacionPrivada = await request(app)
      .post('/graphql')
      .send({
        query: `query VerMesa($id: ID!) { pedido(id: $id) { id mesa { numero pedidos { id } } } }`,
        variables: { id: pedidoId },
      });
    expect(resRelacionPrivada.body.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');

    // Login como barista
    const agenteBarista = request.agent(app);
    await agenteBarista
      .post('/graphql')
      .send({
        query: `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id rol } }`,
        variables: { u: 'test_barista', c: 'BaristaPass2026!' },
      });

    // Transición inválida: PENDIENTE -> LISTO (salteando EN_PREPARACION) -> CA-8
    const resSalto = await agenteBarista
      .post('/graphql')
      .send({
        query: `mutation Cambiar($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }`,
        variables: { id: pedidoId, estado: 'LISTO' },
      });
    expect(resSalto.body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');

    // Transición válida: PENDIENTE -> EN_PREPARACION -> CA-8
    const resPrep = await agenteBarista
      .post('/graphql')
      .send({
        query: `mutation Cambiar($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }`,
        variables: { id: pedidoId, estado: 'EN_PREPARACION' },
      });
    expect(resPrep.body.data.cambiarEstadoPedido.estado).toBe('EN_PREPARACION');

    // Repetir el mismo estado EN_PREPARACION -> EN_PREPARACION debe fallar -> CA-8
    const resRepetido = await agenteBarista
      .post('/graphql')
      .send({
        query: `mutation Cambiar($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }`,
        variables: { id: pedidoId, estado: 'EN_PREPARACION' },
      });
    expect(resRepetido.body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('CA-9, CA-10 y CA-11: valida reseñas, mensaje genérico en login y operaciones ADMIN', async () => {
    // Login fallido (CA-10)
    const resUserMal = await request(app)
      .post('/graphql')
      .send({
        query: `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id } }`,
        variables: { u: 'noexiste', c: '1234' },
      });
    const resPassMal = await request(app)
      .post('/graphql')
      .send({
        query: `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id } }`,
        variables: { u: 'test_admin', c: 'claveincorrecta' },
      });

    expect(resUserMal.body.errors?.[0]?.message).toBe('Usuario o contraseña incorrectos.');
    expect(resPassMal.body.errors?.[0]?.message).toBe('Usuario o contraseña incorrectos.');

    // Login como admin
    const agenteAdmin = request.agent(app);
    const loginAdmin = await agenteAdmin
      .post('/graphql')
      .send({
        query: `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id rol } }`,
        variables: { u: 'test_admin', c: 'AdminPass2026!' },
      });
    const adminId = loginAdmin.body.data.login.id;

    // Auto-cambio de rol prohibido (CA-11)
    const resAutoRol = await agenteAdmin
      .post('/graphql')
      .send({
        query: `mutation CambiarRol($id: ID!, $rol: Rol!) { cambiarRol(usuarioId: $id, rol: $rol) { id } }`,
        variables: { id: adminId, rol: 'CLIENTE' },
      });
    expect(resAutoRol.body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');

    // Crear reseña válida (CA-9)
    const resResena = await agenteAdmin
      .post('/graphql')
      .send({
        query: `mutation Resena($t: String!, $p: Int!) { crearResena(texto: $t, puntaje: $p) { id texto puntaje } }`,
        variables: { t: 'Excelente café de especialidad', p: 5 },
      });
    expect(resResena.body.data.crearResena.puntaje).toBe(5);

    // Reporte por origen como ADMIN (CA-11)
    const resReporte = await agenteAdmin
      .post('/graphql')
      .send({
        query: `query Reporte { reportePorOrigen { origen unidades facturado } }`,
      });
    expect(resReporte.body.errors).toBeUndefined();
    expect(Array.isArray(resReporte.body.data.reportePorOrigen)).toBe(true);
  });

  it('CA-12: consulta 20 pedidos con mesa e ítems en cantidad constante de queries SQL (sin N+1)', async () => {
    const prodRes = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true LIMIT 2',
    );
    const prodA = prodRes.rows[0].id;
    const prodB = prodRes.rows[1]?.id ?? prodA;

    for (let i = 1; i <= 20; i++) {
      const pedRes = await db.query<{ id: number }>(
        `INSERT INTO pedidos (mesa, cliente, estado, total)
         VALUES ($1, 'Cliente N+1', 'abierto', 10000)
         RETURNING id`,
        [String((i % 10) + 1)],
      );
      const pedidoId = pedRes.rows[0].id;
      await db.query(
        `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, 1, 5000), ($1, $3, 1, 5000)`,
        [pedidoId, prodA, prodB],
      );
    }

    const agenteBarista = request.agent(app);
    await agenteBarista
      .post('/graphql')
      .send({
        query: `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id } }`,
        variables: { u: 'test_barista', c: 'BaristaPass2026!' },
      });

    const spyQuery = vi.spyOn(db, 'query');

    const resPedidos = await agenteBarista
      .post('/graphql')
      .send({
        query: `
          query ColaSinNMasUno {
            pedidos {
              id
              estado
              total
              mesa { id numero }
              items {
                cantidad
                subtotal
                producto { id nombre precio }
              }
            }
          }
        `,
      });

    const cantidadConsultasSQL = spyQuery.mock.calls.length;
    spyQuery.mockRestore();

    expect(resPedidos.status).toBe(200);
    expect(resPedidos.body.errors).toBeUndefined();
    expect(resPedidos.body.data.pedidos).toHaveLength(20);
    expect(cantidadConsultasSQL).toBeLessThanOrEqual(6);
  });
});