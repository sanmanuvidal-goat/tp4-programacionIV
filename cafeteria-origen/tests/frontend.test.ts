import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

describe('cliente GraphQL - CA-1 y CA-4', () => {
  let consultar: (operacion: string, variables?: object) => Promise<unknown>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();

    const contexto: Record<string, unknown> = {
      fetch: fetchMock,
      window: {},
      Promise,
      Error,
      JSON,
    };

    const codigo = readFileSync(
      new URL('../src/public/js/graphql.js', import.meta.url),
      'utf8',
    );

    runInNewContext(codigo, contexto);

    consultar = (contexto.window as { consultar: typeof consultar }).consultar;
  });

  it('CA-1: realiza una consulta POST a /graphql con operación y variables', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { productos: [] } }),
    });

    await consultar(
      'query ObtenerProductos { productos { id nombre } }',
      { tipo: 'EXPRESO' },
    );

    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, opciones] = fetchMock.mock.calls[0];

    expect(url).toBe('/graphql');
    expect(opciones.method).toBe('POST');
    expect(JSON.parse(opciones.body)).toEqual({
      query: 'query ObtenerProductos { productos { id nombre } }',
      variables: { tipo: 'EXPRESO' },
    });
  });

  it('CA-4: detecta errores GraphQL aunque HTTP responda 200', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        errors: [{ message: 'No autorizado' }],
      }),
    });

    await expect(consultar('query ObtenerProductos { productos { id } }'))
      .rejects.toThrow('No autorizado');
  });

  it('CA-4: detecta errores HTTP', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({
        errors: [{ message: 'Error interno' }],
      }),
    });

    await expect(consultar('query ObtenerProductos { productos { id } }'))
      .rejects.toThrow();
  });
});