import { ApolloServerErrorCode } from '@apollo/server/errors';
import {
  GraphQLError,
  Kind,
  type ASTNode,
  type DocumentNode,
  type OperationDefinitionNode,
  type SelectionSetNode,
  type ValidationContext,
  visit,
} from 'graphql';

export const MAX_PROFUNDIDAD_CONSULTA = 6;
export const MAX_ALIAS_OPERACION = 15;
export const MAX_COMPLEJIDAD_OPERACION = 300;
export const MAX_ALIAS_LOGIN = 3;

export type CodigoErrorGraphQL =
  | 'BAD_USER_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_SERVER_ERROR';

const CODIGOS_PERMITIDOS = new Set<CodigoErrorGraphQL>([
  'BAD_USER_INPUT',
  'NOT_FOUND',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'TOO_MANY_REQUESTS',
  'INTERNAL_SERVER_ERROR',
]);

const MENSAJE_INTERNO_GENERICO = 'Error interno del servidor';

export class ErrorDominioGraphQL extends GraphQLError {
  public readonly codigo: CodigoErrorGraphQL;

  constructor(
    mensaje: string,
    codigo: CodigoErrorGraphQL,
    extraExtensions?: Record<string, string | number | boolean>,
  ) {
    super(mensaje, {
      extensions: {
        code: codigo,
        ...(extraExtensions ?? {}),
      },
    });
    this.name = 'ErrorDominioGraphQL';
    this.codigo = codigo;
  }
}

function obtenerOperacionActiva(
  document: DocumentNode,
  operationName?: string | null,
): OperationDefinitionNode | null {
  const operaciones = document.definitions.filter(
    (def): def is OperationDefinitionNode => def.kind === Kind.OPERATION_DEFINITION,
  );

  const primera = operaciones[0];
  if (!primera) {
    return null;
  }

  if (operationName) {
    return operaciones.find((op) => op.name?.value === operationName) ?? primera;
  }

  return primera;
}

function calcularProfundidadMaxima(
  selectionSet: SelectionSetNode | undefined,
  nivelActual: number,
): number {
  if (!selectionSet) {
    return nivelActual;
  }

  let maxima = nivelActual;

  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      if (selection.name.value.startsWith('__')) {
        continue;
      }
      const profundidadHijo = calcularProfundidadMaxima(
        selection.selectionSet,
        nivelActual + 1,
      );
      if (profundidadHijo > maxima) {
        maxima = profundidadHijo;
      }
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      const profundidadFragmento = calcularProfundidadMaxima(
        selection.selectionSet,
        nivelActual,
      );
      if (profundidadFragmento > maxima) {
        maxima = profundidadFragmento;
      }
    }
  }

  return maxima;
}

function contarInvocacionesLogin(selectionSet: SelectionSetNode | undefined): number {
  if (!selectionSet) {
    return 0;
  }

  let total = 0;
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD && selection.name.value === 'login') {
      total += 1;
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      total += contarInvocacionesLogin(selection.selectionSet);
    }
  }
  return total;
}

function contarAliasYComplejidad(
  selectionSet: SelectionSetNode | undefined,
  multiplicador: number,
): { aliasCount: number; complejidad: number } {
  if (!selectionSet) {
    return { aliasCount: 0, complejidad: 0 };
  }

  let aliasCount = 0;
  let complejidad = 0;

  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      if (selection.name.value.startsWith('__')) {
        continue;
      }

      if (selection.alias) {
        aliasCount += 1;
      }

      const costoCampo = (selection.alias ? 2 : 1) * multiplicador;
      complejidad += costoCampo;

      const tieneSubseleccion = Boolean(selection.selectionSet);
      const multiplicadorHijo = tieneSubseleccion
        ? Math.min(multiplicador * 5, 25)
        : multiplicador;

      const sub = contarAliasYComplejidad(selection.selectionSet, multiplicadorHijo);
      aliasCount += sub.aliasCount;
      complejidad += sub.complejidad;
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      const sub = contarAliasYComplejidad(selection.selectionSet, multiplicador);
      aliasCount += sub.aliasCount;
      complejidad += sub.complejidad;
    }
  }

  return { aliasCount, complejidad };
}

export function validarLimitesOperacion(
  document: DocumentNode,
  operationName?: string | null,
): void {
  const operacion = obtenerOperacionActiva(document, operationName);
  if (!operacion) {
    return;
  }

  const profundidad = calcularProfundidadMaxima(operacion.selectionSet, 0);
  if (profundidad > MAX_PROFUNDIDAD_CONSULTA) {
    throw new ErrorDominioGraphQL(
      `La consulta supera la profundidad máxima permitida (${MAX_PROFUNDIDAD_CONSULTA}).`,
      'BAD_USER_INPUT',
      { maxDepth: MAX_PROFUNDIDAD_CONSULTA },
    );
  }

  if (
    operacion.operation === 'mutation' &&
    contarInvocacionesLogin(operacion.selectionSet) > MAX_ALIAS_LOGIN
  ) {
    throw new ErrorDominioGraphQL(
      `No se permiten más de ${MAX_ALIAS_LOGIN} invocaciones de login por operación.`,
      'TOO_MANY_REQUESTS',
      { maxLoginAliases: MAX_ALIAS_LOGIN },
    );
  }

  const { aliasCount, complejidad } = contarAliasYComplejidad(
    operacion.selectionSet,
    1,
  );

  if (aliasCount > MAX_ALIAS_OPERACION) {
    throw new ErrorDominioGraphQL(
      `La consulta supera el límite de alias permitido (${MAX_ALIAS_OPERACION}).`,
      'TOO_MANY_REQUESTS',
      { maxAliases: MAX_ALIAS_OPERACION },
    );
  }

  if (complejidad > MAX_COMPLEJIDAD_OPERACION) {
    throw new ErrorDominioGraphQL(
      `La consulta supera el costo máximo permitido (${MAX_COMPLEJIDAD_OPERACION}).`,
      'TOO_MANY_REQUESTS',
      { maxComplexity: MAX_COMPLEJIDAD_OPERACION },
    );
  }
}

export function reglaLimitesConsulta(context: ValidationContext) {
  return {
    Document(node: DocumentNode) {
      const operacion = obtenerOperacionActiva(node);
      if (!operacion) {
        return;
      }

      const profundidad = calcularProfundidadMaxima(operacion.selectionSet, 0);
      if (profundidad > MAX_PROFUNDIDAD_CONSULTA) {
        context.reportError(
          new ErrorDominioGraphQL(
            `La consulta supera la profundidad máxima permitida (${MAX_PROFUNDIDAD_CONSULTA}).`,
            'BAD_USER_INPUT',
            { maxDepth: MAX_PROFUNDIDAD_CONSULTA },
          ),
        );
      }

      if (
        operacion.operation === 'mutation' &&
        contarInvocacionesLogin(operacion.selectionSet) > MAX_ALIAS_LOGIN
      ) {
        context.reportError(
          new ErrorDominioGraphQL(
            `No se permiten más de ${MAX_ALIAS_LOGIN} invocaciones de login por operación.`,
            'TOO_MANY_REQUESTS',
            { maxLoginAliases: MAX_ALIAS_LOGIN },
          ),
        );
      }

      const { aliasCount, complejidad } = contarAliasYComplejidad(
        operacion.selectionSet,
        1,
      );

      if (aliasCount > MAX_ALIAS_OPERACION) {
        context.reportError(
          new ErrorDominioGraphQL(
            `La consulta supera el límite de alias permitido (${MAX_ALIAS_OPERACION}).`,
            'TOO_MANY_REQUESTS',
            { maxAliases: MAX_ALIAS_OPERACION },
          ),
        );
      }

      if (complejidad > MAX_COMPLEJIDAD_OPERACION) {
        context.reportError(
          new ErrorDominioGraphQL(
            `La consulta supera el costo máximo permitido (${MAX_COMPLEJIDAD_OPERACION}).`,
            'TOO_MANY_REQUESTS',
            { maxComplexity: MAX_COMPLEJIDAD_OPERACION },
          ),
        );
      }
    },
    Field(node: ASTNode) {
      if (node.kind === Kind.FIELD && node.name.value.startsWith('__')) {
        return;
      }
    },
  };
}

function normalizarCodigo(
  formattedError: { message: string; extensions?: Record<string, unknown> },
  error: unknown,
): CodigoErrorGraphQL {
  if (error instanceof ErrorDominioGraphQL) {
    return error.codigo;
  }

  if (error instanceof GraphQLError) {
    if (error.originalError instanceof ErrorDominioGraphQL) {
      return error.originalError.codigo;
    }
    const extCode = error.extensions?.code;
    if (
      typeof extCode === 'string' &&
      CODIGOS_PERMITIDOS.has(extCode as CodigoErrorGraphQL)
    ) {
      return extCode as CodigoErrorGraphQL;
    }
  }

  const codigoRaw = formattedError.extensions?.code;
  if (
    typeof codigoRaw === 'string' &&
    CODIGOS_PERMITIDOS.has(codigoRaw as CodigoErrorGraphQL)
  ) {
    return codigoRaw as CodigoErrorGraphQL;
  }

  if (
    codigoRaw === ApolloServerErrorCode.BAD_USER_INPUT ||
    codigoRaw === ApolloServerErrorCode.GRAPHQL_VALIDATION_FAILED ||
    codigoRaw === ApolloServerErrorCode.GRAPHQL_PARSE_FAILED
  ) {
    if (
      /límite de alias permitido|costo máximo permitido|invocaciones de login/i.test(
        formattedError.message,
      )
    ) {
      return 'TOO_MANY_REQUESTS';
    }
    return 'BAD_USER_INPUT';
  }

  return 'INTERNAL_SERVER_ERROR';
}

export function formatearErrorGraphQL(
  formattedError: {
    message: string;
    locations?: ReadonlyArray<{ line: number; column: number }>;
    path?: ReadonlyArray<string | number>;
    extensions?: Record<string, unknown>;
  },
  error: unknown,
): {
  message: string;
  locations?: ReadonlyArray<{ line: number; column: number }>;
  path?: ReadonlyArray<string | number>;
  extensions: { code: CodigoErrorGraphQL };
} {
  const codigo = normalizarCodigo(formattedError, error);

  if (codigo === 'INTERNAL_SERVER_ERROR') {
    return {
      message: MENSAJE_INTERNO_GENERICO,
      ...(formattedError.locations ? { locations: formattedError.locations } : {}),
      ...(formattedError.path ? { path: formattedError.path } : {}),
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    };
  }

  let mensajeLimpio =
    typeof formattedError.message === 'string' &&
    formattedError.message.trim().length > 0
      ? formattedError.message
      : 'Solicitud inválida.';

  // Falla 31: ocultar sugerencias "Did you mean ..." en producción
  if (process.env.NODE_ENV === 'production') {
    mensajeLimpio = mensajeLimpio.replace(/\s*Did you mean[^?]*\?/gi, '');
  }

  return {
    message: mensajeLimpio,
    ...(formattedError.locations ? { locations: formattedError.locations } : {}),
    ...(formattedError.path ? { path: formattedError.path } : {}),
    extensions: { code: codigo },
  };
}

export function recorrerSeleccion(
  selectionSet: SelectionSetNode | undefined,
  onField: (fieldName: string) => void,
): void {
  if (!selectionSet) {
    return;
  }

  visit(selectionSet, {
    Field(fieldNode) {
      onField(fieldNode.name.value);
    },
  });
}