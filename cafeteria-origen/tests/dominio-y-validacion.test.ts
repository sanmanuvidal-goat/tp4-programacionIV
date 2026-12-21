import { describe, it, expect } from 'vitest';
import { parse } from 'graphql';
import { calcularPrecio } from '../src/catalogo';
import {
  validarLimitesOperacion,
  formatearErrorGraphQL,
  ErrorDominioGraphQL,
} from '../src/graphql/seguridad';

describe('Etapa 6 — Tests Unitarios de Dominio y Validación GraphQL', () => {
  it('calcula correctamente el precio según gramos, precioPorGramo y precioBase', () => {
    const precio = calcularPrecio({
      gramos: 18,
      precio_por_gramo: 180,
      precio_base: 2500,
    });
    expect(precio).toBe(18 * 180 + 2500);
  });

  it('valida profundidad y alias en AST sin tocar base de datos', () => {
    const docValido = parse('query { productos { id nombre precio } }');
    expect(() => validarLimitesOperacion(docValido)).not.toThrow();

    const docProfundo = parse(`
      query {
        pedido(id: "1") {
          mesa {
            pedidos {
              mesa {
                pedidos {
                  mesa {
                    pedidos { id }
                  }
                }
              }
            }
          }
        }
      }
    `);
    expect(() => validarLimitesOperacion(docProfundo)).toThrowError(
      /profundidad máxima/,
    );
  });

  it('sanitiza errores internos y oculta sugerencias "Did you mean" en producción', () => {
    const errInterno = formatearErrorGraphQL(
      { message: 'SELECT * FROM usuarios WHERE secret = 123' },
      new Error('Fallo SQL crudo'),
    );
    expect(errInterno.message).toBe('Error interno del servidor');
    expect(errInterno.extensions.code).toBe('INTERNAL_SERVER_ERROR');

    const envPrevio = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const errCampo = formatearErrorGraphQL(
        {
          message: 'Cannot query field "usuariosx" on type "Query". Did you mean "usuarios"?',
          extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
        },
        new ErrorDominioGraphQL('Error validación', 'BAD_USER_INPUT'),
      );
      expect(errCampo.message).not.toContain('Did you mean');
    } finally {
      process.env.NODE_ENV = envPrevio;
    }
  });
});