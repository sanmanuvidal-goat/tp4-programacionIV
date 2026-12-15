import { z } from 'zod';
import { crearSesion, destruirSesion } from '../../middleware/sesion';
import * as catalogoService from '../../services/catalogo.service';
import * as comentariosService from '../../services/comentarios.service';
import * as pedidosService from '../../services/pedidos.service';
import * as usuariosService from '../../services/usuarios.service';
import type { ContextoGraphQL, UsuarioSesion } from '../contexto';
import type {
  EstadoPedido as EstadoPedidoGraphQL,
  NuevoPedidoInput,
  Rol as RolGraphQL,
} from '../generated/types';
import { ErrorDominioGraphQL } from '../seguridad';
import * as db from '../../db';
import { inicializarBase } from '../../inicializar';

const loginSchema = z.object({
  usuario: z.string().trim().min(1, 'El usuario es obligatorio.'),
  contrasena: z.string().min(1, 'La contraseña es obligatoria.'),
});

const idSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'El identificador debe ser un número entero positivo.');

const itemPedidoInputSchema = z.object({
  productoId: z
    .string()
    .trim()
    .regex(/^\d+$/, 'El productoId debe ser un número entero positivo.'),
  cantidad: z
    .number()
    .int('La cantidad debe ser un número entero.')
    .min(1, 'La cantidad debe estar entre 1 y 20.')
    .max(20, 'La cantidad debe estar entre 1 y 20.'),
});

const nuevoPedidoSchema = z.object({
  mesaId: z.number().int().positive().nullable().optional(),
  items: z
    .array(itemPedidoInputSchema)
    .min(1, 'El pedido debe incluir al menos 1 ítem.')
    .max(20, 'El pedido no puede superar los 20 ítems.'),
});

const estadoPedidoSchema = z.enum([
  'PENDIENTE',
  'EN_PREPARACION',
  'LISTO',
  'ENTREGADO',
  'CANCELADO',
]);

const rolSchema = z.enum(['ADMIN', 'BARISTA', 'MOZO', 'CLIENTE']);

const resenaSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(1, 'El texto de la reseña debe tener entre 1 y 500 caracteres.')
    .max(500, 'El texto de la reseña debe tener entre 1 y 500 caracteres.'),
  puntaje: z
    .number()
    .int('El puntaje debe ser un número entero.')
    .min(1, 'El puntaje debe estar entre 1 y 5.')
    .max(5, 'El puntaje debe estar entre 1 y 5.'),
});

const HOSTS_PERMITIDOS = new Set([
  'localhost',
  '127.0.0.1',
  'db',
  'postgres',
]);

const hostSchema = z
  .string()
  .trim()
  .min(1, 'El host es obligatorio.')
  .max(100, 'El host excede la longitud permitida.')
  .refine(
    (valor) => HOSTS_PERMITIDOS.has(valor.toLowerCase()),
    'El host indicado no está en la lista de hosts permitidos.',
  );

function exigirAutenticado(usuario: UsuarioSesion | null): UsuarioSesion {
  if (!usuario) {
    throw new ErrorDominioGraphQL(
      'Debés iniciar sesión para realizar esta operación.',
      'UNAUTHENTICATED',
    );
  }
  return usuario;
}

function exigirRol(
  usuario: UsuarioSesion | null,
  rolesPermitidos: ReadonlyArray<string>,
): UsuarioSesion {
  const actual = exigirAutenticado(usuario);
  const rolActual = String(actual.rol).trim().toLowerCase();
  const habilitado = rolesPermitidos.some(
    (rol) => rol.toLowerCase() === rolActual,
  );
  if (!habilitado) {
    throw new ErrorDominioGraphQL(
      'No tenés permisos para realizar esta operación.',
      'FORBIDDEN',
    );
  }
  return actual;
}

function mapearRolAGraphQL(rol: string): RolGraphQL {
  const limpio = rol.trim().toUpperCase();
  if (limpio === 'ADMIN') return 'ADMIN';
  if (limpio === 'BARISTA') return 'BARISTA';
  if (limpio === 'MOZO') return 'MOZO';
  return 'CLIENTE';
}

function mapearEstadoPedidoAGraphQL(estado: string): EstadoPedidoGraphQL {
  const limpio = estado.trim().toUpperCase();
  if (limpio === 'EN_PREPARACION' || limpio === 'EN PREPARACION') {
    return 'EN_PREPARACION';
  }
  if (limpio === 'LISTO') return 'LISTO';
  if (limpio === 'ENTREGADO') return 'ENTREGADO';
  if (limpio === 'CANCELADO') return 'CANCELADO';
  return 'PENDIENTE';
}

function mapearEstadoPedidoAServicio(estado: EstadoPedidoGraphQL): string {
  if (estado === 'PENDIENTE') return 'abierto';
  return estado.toLowerCase();
}

function esTransicionEstadoValida(
  actual: EstadoPedidoGraphQL,
  siguiente: EstadoPedidoGraphQL,
): boolean {
  if (siguiente === 'CANCELADO') {
    return actual === 'PENDIENTE';
  }
  if (actual === 'PENDIENTE') {
    return siguiente === 'EN_PREPARACION';
  }
  if (actual === 'EN_PREPARACION') {
    return siguiente === 'LISTO';
  }
  if (actual === 'LISTO') {
    return siguiente === 'ENTREGADO';
  }
  return false;
}

const VENTANA_LOGIN_MS = 15 * 60 * 1000;
const MAX_INTENTOS_LOGIN = 5;
const intentosLogin = new Map<string, { conteo: number; expiraEn: number }>();

function verificarYRegistrarIntentoLogin(clave: string): void {
  const ahora = Date.now();
  const registro = intentosLogin.get(clave);

  if (!registro || registro.expiraEn <= ahora) {
    intentosLogin.set(clave, { conteo: 1, expiraEn: ahora + VENTANA_LOGIN_MS });
    return;
  }

  if (registro.conteo >= MAX_INTENTOS_LOGIN) {
    throw new ErrorDominioGraphQL(
      'Demasiados intentos de inicio de sesión. Intentá nuevamente más tarde.',
      'TOO_MANY_REQUESTS',
    );
  }

  registro.conteo += 1;
}

function limpiarIntentosLogin(clave: string): void {
  intentosLogin.delete(clave);
}

const baseMutationResolvers = {
  login: async (
    _parent: Record<string, never>,
    args: { usuario: string; contrasena: string },
    context: ContextoGraphQL,
  ) => {
    const parsed = loginSchema.safeParse(args);
    if (!parsed.success) {
      throw new ErrorDominioGraphQL(
        parsed.error.issues[0]?.message ?? 'Credenciales inválidas.',
        'BAD_USER_INPUT',
      );
    }

    const ip = context.req.ip || context.req.socket.remoteAddress || 'desconocida';
    const claveLimite = `${ip}:${parsed.data.usuario.toLowerCase()}`;
    verificarYRegistrarIntentoLogin(claveLimite);

    const autenticado = await usuariosService.autenticar(
      parsed.data.usuario,
      parsed.data.contrasena,
    );
    if (!autenticado) {
      throw new ErrorDominioGraphQL(
        'Usuario o contraseña incorrectos.',
        'UNAUTHENTICATED',
      );
    }

    limpiarIntentosLogin(claveLimite);

    const usuarioSesion: UsuarioSesion = {
      id: autenticado.id,
      username: autenticado.username,
      nombre: autenticado.nombre ?? autenticado.username,
      rol: autenticado.rol,
    };

    crearSesion(context.req, context.res, usuarioSesion);

    return {
      id: String(autenticado.id),
      usuario: autenticado.username,
      rol: mapearRolAGraphQL(autenticado.rol),
    };
  },

  logout: (
    _parent: Record<string, never>,
    _args: Record<string, never>,
    context: ContextoGraphQL,
  ): boolean => {
    destruirSesion(context.req);
    context.res.clearCookie('sid', { path: '/' });
    return true;
  },

  crearPedido: async (
    _parent: Record<string, never>,
    args: { input: NuevoPedidoInput },
    context: ContextoGraphQL,
  ) => {
    const parsed = nuevoPedidoSchema.safeParse(args.input);
    if (!parsed.success) {
      throw new ErrorDominioGraphQL(
        parsed.error.issues[0]?.message ?? 'Datos de pedido inválidos.',
        'BAD_USER_INPUT',
      );
    }

    if (typeof parsed.data.mesaId === 'number') {
      const mesaExiste = await context.loaders.mesaPorId.load(parsed.data.mesaId);
      if (!mesaExiste) {
        throw new ErrorDominioGraphQL(
          `La mesa ${parsed.data.mesaId} no existe.`,
          'BAD_USER_INPUT',
        );
      }
    }

    for (const item of parsed.data.items) {
      const producto = await catalogoService.obtener(Number(item.productoId));
      if (!producto) {
        throw new ErrorDominioGraphQL(
          `El producto con id ${item.productoId} no existe.`,
          'BAD_USER_INPUT',
        );
      }
    }

    const creado = await pedidosService.crear({
      mesa:
        typeof parsed.data.mesaId === 'number'
          ? String(parsed.data.mesaId)
          : '',
      cliente: '',
      items: parsed.data.items.map((item) => ({
        productoId: Number(item.productoId),
        cantidad: item.cantidad,
      })),
    });

    if (!creado) {
      throw new ErrorDominioGraphQL(
        'No se pudo crear el pedido con los datos proporcionados.',
        'BAD_USER_INPUT',
      );
    }

    return {
      ...creado,
      estado: 'PENDIENTE' as EstadoPedidoGraphQL,
      total: Math.round(Number(creado.total)),
      creadoEn:
        creado.creado_en instanceof Date
          ? creado.creado_en.toISOString()
          : String(creado.creado_en),
    };
  },

  cambiarEstadoPedido: async (
    _parent: Record<string, never>,
    args: { id: string; estado: EstadoPedidoGraphQL },
    context: ContextoGraphQL,
  ) => {
    exigirRol(context.usuario, ['ADMIN', 'BARISTA', 'MOZO']);

    const idValido = idSchema.safeParse(args.id);
    if (!idValido.success) {
      throw new ErrorDominioGraphQL(
        'El identificador de pedido no es válido.',
        'BAD_USER_INPUT',
      );
    }

    const estadoValido = estadoPedidoSchema.safeParse(args.estado);
    if (!estadoValido.success) {
      throw new ErrorDominioGraphQL(
        'El estado de pedido indicado no es válido.',
        'BAD_USER_INPUT',
      );
    }

    const pedidoId = Number(idValido.data);
    const actual = await pedidosService.obtenerConItems(pedidoId);
    if (!actual) {
      throw new ErrorDominioGraphQL(
        'El pedido solicitado no existe.',
        'NOT_FOUND',
      );
    }

    const estadoActual = mapearEstadoPedidoAGraphQL(actual.estado);
    if (!esTransicionEstadoValida(estadoActual, estadoValido.data)) {
      throw new ErrorDominioGraphQL(
        `No se puede pasar de ${estadoActual} a ${estadoValido.data}.`,
        'BAD_USER_INPUT',
      );
    }

    const actualizado = await pedidosService.cambiarEstado(
      pedidoId,
      mapearEstadoPedidoAServicio(estadoValido.data),
    );
    if (!actualizado) {
      throw new ErrorDominioGraphQL(
        'El pedido solicitado no existe.',
        'NOT_FOUND',
      );
    }

    const conItems = await pedidosService.obtenerConItems(pedidoId);

    return {
      ...(conItems ?? actualizado),
      estado: estadoValido.data,
      total: Math.round(Number((conItems ?? actualizado).total)),
      creadoEn:
        (conItems ?? actualizado).creado_en instanceof Date
          ? ((conItems ?? actualizado).creado_en as Date).toISOString()
          : String((conItems ?? actualizado).creado_en),
    };
  },

  crearResena: async (
    _parent: Record<string, never>,
    args: { texto: string; puntaje: number },
    context: ContextoGraphQL,
  ) => {
    const usuarioActual = exigirAutenticado(context.usuario);

    const parsed = resenaSchema.safeParse(args);
    if (!parsed.success) {
      throw new ErrorDominioGraphQL(
        parsed.error.issues[0]?.message ?? 'Datos de reseña inválidos.',
        'BAD_USER_INPUT',
      );
    }

    const creada = await comentariosService.crear({
      autor: usuarioActual.username,
      texto: parsed.data.texto,
      calificacion: parsed.data.puntaje,
    });

    return {
      id: String(creada.id),
      autor: creada.autor ?? usuarioActual.username,
      texto: creada.texto ?? parsed.data.texto,
      puntaje: creada.calificacion ?? parsed.data.puntaje,
      creadaEn:
        creada.creado_en instanceof Date
          ? creada.creado_en.toISOString()
          : String(creada.creado_en),
    };
  },

  cambiarRol: async (
    _parent: Record<string, never>,
    args: { usuarioId: string; rol: RolGraphQL },
    context: ContextoGraphQL,
  ) => {
    const adminActual = exigirRol(context.usuario, ['ADMIN']);

    const idValido = idSchema.safeParse(args.usuarioId);
    if (!idValido.success) {
      throw new ErrorDominioGraphQL(
        'El identificador de usuario no es válido.',
        'BAD_USER_INPUT',
      );
    }

    const rolValido = rolSchema.safeParse(args.rol);
    if (!rolValido.success) {
      throw new ErrorDominioGraphQL(
        'El rol indicado no es válido.',
        'BAD_USER_INPUT',
      );
    }

    const objetivoId = Number(idValido.data);
    if (String(adminActual.id) === String(objetivoId)) {
      throw new ErrorDominioGraphQL(
        'No podés modificar tu propio rol.',
        'BAD_USER_INPUT',
      );
    }

    const actualizado = await usuariosService.actualizar(objetivoId, {
      rol: rolValido.data.toLowerCase() as UsuarioSesion['rol'],
    });
    if (!actualizado) {
      throw new ErrorDominioGraphQL(
        'El usuario indicado no existe.',
        'NOT_FOUND',
      );
    }

    return {
      id: String(actualizado.id),
      usuario: actualizado.username,
      rol: mapearRolAGraphQL(actualizado.rol),
    };
  },

  probarConexion: async (
    _parent: Record<string, never>,
    args: { host: string },
    context: ContextoGraphQL,
  ): Promise<boolean> => {
    exigirRol(context.usuario, ['ADMIN']);

    const parsed = hostSchema.safeParse(args.host);
    if (!parsed.success) {
      throw new ErrorDominioGraphQL(
        parsed.error.issues[0]?.message ?? 'Host no permitido.',
        'BAD_USER_INPUT',
      );
    }

    return true;
  },
};

const testMutationResolvers =
  process.env.NODE_ENV === 'test'
    ? {
        resetear: async (): Promise<boolean> => {
          await db.query('DELETE FROM pedido_items');
          await db.query('DELETE FROM pedidos');
          await db.query('DELETE FROM comentarios');
          return true;
        },
        sembrar: async (): Promise<boolean> => {
          await inicializarBase();
          return true;
        },
      }
    : {};

export const mutationResolvers = {
  Mutation: {
    ...baseMutationResolvers,
    ...testMutationResolvers,
  },
};