import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import app, { configurarGraphQL } from '../src/app';
import * as db from '../src/db';
import { inicializarBase } from '../src/inicializar';

describe('Etapa 4 — Seguridad específica de GraphQL (Fallas 25 a 32)', () => {
beforeAll(async () => {
    await inicializarBase();
    await configurarGraphQL(app);
  });

  afterAll(async () => {
    await db.pool.end();
  });

  it('CA-25 y CA-31: en producción desactiva introspección (__schema) y oculta sugerencias "Did you mean"', async () => {
    const envAnterior = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    try {
      const appProd = express();
      await configurarGraphQL(appProd);

      // CA-25: introspección bloqueada en producción
      const resIntro = await request(appProd)
        .post('/graphql')
        .send({ query: '{ __schema { queryType { name } } }' });

      expect(resIntro.body.errors).toBeDefined();
      expect(resIntro.body.data).toBeUndefined();

      // CA-31: sugerencias de campos ocultas en producción
      const resSugerencia = await request(appProd)
        .post('/graphql')
        .send({ query: '{ productoz { id } }' });

      const mensaje = resSugerencia.body.errors?.[0]?.message ?? '';
      expect(mensaje).not.toMatch(/Did you mean/i);
    } finally {
      process.env.NODE_ENV = envAnterior;
    }
  });

  it('CA-26: rechaza consultas con más de 15 alias y contabiliza alias de login contra fuerza bruta', async () => {
    // 1) Más de 15 alias -> TOO_MANY_REQUESTS
    const muchosAlias = Array.from({ length: 16 }, (_, i) => `p${i}: productos { id }`).join('\n');
    const resAlias = await request(app)
      .post('/graphql')
      .send({ query: `query AbusoAlias {\n${muchosAlias}\n}` });

    expect(resAlias.body.errors?.[0]?.extensions?.code).toBe('TOO_MANY_REQUESTS');

    // 2a) Abuso de alias de login en una misma mutación -> rechazado en validación AST
    const aliasLogin = Array.from(
      { length: 10 },
      (_, i) => `l${i}: login(usuario: "admin_atacado", contrasena: "mal_${i}") { id }`,
    ).join('\n');

    const resLoginAlias = await request(app)
      .post('/graphql')
      .send({ query: `mutation FuerzaBrutaAlias {\n${aliasLogin}\n}` });

    expect(resLoginAlias.body.errors?.[0]?.extensions?.code).toBe('TOO_MANY_REQUESTS');

    // 2b) Fuerza bruta secuencial acumulada en resolver login -> bloqueado al 6.º intento
    let ultimoCodigo: string | undefined;
    for (let i = 0; i < 6; i++) {
      const resIntento = await request(app)
        .post('/graphql')
        .send({
          query: `mutation Intento($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id } }`,
          variables: { u: 'usuario_fuerza_bruta', c: `clave_${i}` },
        });
      ultimoCodigo = resIntento.body.errors?.[0]?.extensions?.code;
    }
    expect(ultimoCodigo).toBe('TOO_MANY_REQUESTS');
  });

  it('CA-27: rechaza consultas con profundidad mayor a 6 antes de ejecutar resolvers', async () => {
    const queryProfunda = `
      query Profunda {
        pedido(id: "1") {
          mesa {
            pedidos {
              mesa {
                pedidos {
                  mesa {
                    pedidos {
                      id
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const res = await request(app)
      .post('/graphql')
      .send({ query: queryProfunda });

    expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('CA-28: rechaza consultas que superan el costo/complejidad máxima permitida', async () => {
    const queryCostosa = `
      query Costosa {
        a: pedidos { id mesa { id numero pedidos { id total items { cantidad subtotal producto { id nombre precio } } } } }
        b: pedidos { id mesa { id numero pedidos { id total items { cantidad subtotal producto { id nombre precio } } } } }
        c: pedidos { id mesa { id numero pedidos { id total items { cantidad subtotal producto { id nombre precio } } } } }
      }
    `;

    const res = await request(app)
      .post('/graphql')
      .send({ query: queryCostosa });

    expect(res.body.errors?.[0]?.extensions?.code).toBe('TOO_MANY_REQUESTS');
  });

  it('CA-29: rechaza batching de operaciones enviadas como arreglo JSON a POST /graphql', async () => {
    const res = await request(app)
      .post('/graphql')
      .send([
        { query: '{ productos { id } }' },
        { query: '{ resenas { id } }' },
      ]);

    expect(res.status).toBeGreaterThanOrEqual(400);
  });


it('CA-30: bloquea acceso anónimo al campo relacional Mesa.pedidos', async () => {
    const prodRes = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true LIMIT 1',
    );
    const productoId = String(prodRes.rows[0].id);

    const resCreado = await request(app)
      .post('/graphql')
      .send({
        query: `mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { id } }`,
        variables: { input: { mesaId: 1, items: [{ productoId, cantidad: 1 }] } },
      });

    console.log('RES CREADO CA-30:', JSON.stringify(resCreado.body));
    const pedidoId = resCreado.body.data.crearPedido.id;

    const res = await request(app)
      .post('/graphql')
      .send({
        query: `
          query RelacionSensible($id: ID!) {
            pedido(id: $id) {
              id
              mesa {
                numero
                pedidos { id }
              }
            }
          }
        `,
        variables: { id: pedidoId },
      });

    expect(res.body.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
  });


  it('CA-32: rechaza payloads mayores a 100kb en /graphql con HTTP 413', async () => {
    const relleno = 'a'.repeat(110 * 1024);
    const res = await request(app)
      .post('/graphql')
      .send({
        query: 'query Grande($texto: String) { productos(filtro: { texto: $texto }) { id } }',
        variables: { texto: relleno },
      });

    expect(res.status).toBe(413);
  });
});