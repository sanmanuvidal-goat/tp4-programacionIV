import { z } from 'zod';
import * as catalogoService from '../../services/catalogo.service';
import * as comentariosService from '../../services/comentarios.service';
import * as pedidosService from '../../services/pedidos.service';
import * as reportesService from '../../services/reportes.service';
import * as usuariosService from '../../services/usuarios.service';
import type { ContextoGraphQL, UsuarioSesion } from '../contexto';
import type {
    EstadoPedido as EstadoPedidoGraphQL,
    FiltroProductos,
    Rol as RolGraphQL,
} from '../generated/types';
import { ErrorDominioGraphQL } from '../seguridad';
import { mapearTipoProductoAServicio } from './producto';

const idSchema = z
    .string()
    .trim()
    .regex(/^\d+$/, 'El identificador debe ser un número entero positivo.');

const filtroProductosSchema = z
    .object({
    tipo: z.enum(['EXPRESO', 'FILTRADO', 'PASTELERIA']).nullable().optional(),
    origen: z.string().trim().min(1).max(80).nullable().optional(),
    texto: z.string().trim().min(1).max(120).nullable().optional(),
    precioMax: z.number().int().nonnegative().nullable().optional(),
    })
    .nullable()
    .optional();

const filtroPedidosSchema = z.object({
    mesaId: z.number().int().positive().nullable().optional(),
    estado: z
    .enum([
        'PENDIENTE',
        'EN_PREPARACION',
        'LISTO',
        'ENTREGADO',
        'CANCELADO',
    ])
    .nullable()
    .optional(),
});

const filtroReporteSchema = z.object({
    desde: z.string().trim().nullable().optional(),
    hasta: z.string().trim().nullable().optional(),
});

function exigirAutenticado(usuario: UsuarioSesion | null): UsuarioSesion {
    if (!usuario) {
        throw new ErrorDominioGraphQL(
        'Debés iniciar sesión para realizar esta consulta.',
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
    const rolActual = String(actual.rol).toLowerCase();
    const habilitado = rolesPermitidos.some(
        (rol) => rol.toLowerCase() === rolActual,
    );
    if (!habilitado) {
        throw new ErrorDominioGraphQL(
        'No tenés permisos para acceder a este recurso.',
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

function mapearEstadoPedidoAServicio(
    estado: EstadoPedidoGraphQL | null | undefined,
): string | undefined {
    if (!estado) return undefined;
    if (estado === 'PENDIENTE') return 'abierto';
    return estado.toLowerCase();
}

export const queryResolvers = {
    Query: {
        productos: async (
            _parent: Record<string, never>,
            args: { filtro?: FiltroProductos | null },
        ) => {
        const parsed = filtroProductosSchema.safeParse(args.filtro);
        if (!parsed.success) {
            throw new ErrorDominioGraphQL(
            parsed.error.issues[0]?.message ?? 'Filtro de productos inválido.',
            'BAD_USER_INPUT',
            );
        }

        const filtro = parsed.data;
        const lista = await catalogoService.listar({
            tipo: mapearTipoProductoAServicio(filtro?.tipo),
            variedad: filtro?.origen ?? undefined,
            q: filtro?.texto ?? undefined,
        });

        if (typeof filtro?.precioMax === 'number') {
            return lista.filter((item) => item.precio <= filtro.precioMax!);
        }

        return lista;
    },

    producto: async (
        _parent: Record<string, never>,
        args: { id: string },
    ) => {
        const idValido = idSchema.safeParse(args.id);
            if (!idValido.success) {
                throw new ErrorDominioGraphQL(
                'El identificador de producto no es válido.',
                'BAD_USER_INPUT',
            );
        }

        return catalogoService.obtener(Number(idValido.data));
    },

    pedido: async (
        _parent: Record<string, never>,
        args: { id: string },
        context: ContextoGraphQL,
    ) => {
        const idValido = idSchema.safeParse(args.id);
        if (!idValido.success) {
            throw new ErrorDominioGraphQL(
            'El identificador de pedido no es válido.',
            'BAD_USER_INPUT',
            );
        }

        const pedidoId = Number(idValido.data);
        const pedido = await pedidosService.obtenerConItems(pedidoId);
        if (!pedido) {
            throw new ErrorDominioGraphQL(
            'El pedido solicitado no existe.',
            'NOT_FOUND',
            );
        }

        const items = await context.loaders.itemsPorPedidoId.load(pedido.id);

        return {
            ...pedido,
            estado: mapearEstadoPedidoAGraphQL(pedido.estado),
            total: Math.round(Number(pedido.total)),
            creadoEn:
            pedido.creado_en instanceof Date
            ? pedido.creado_en.toISOString()
            : String(pedido.creado_en),
        items,
        };
    },

    pedidos: async (
        _parent: Record<string, never>,
        args: {
        mesaId?: number | null;
        estado?: EstadoPedidoGraphQL | null;
        },
        context: ContextoGraphQL,
    ) => {
        exigirRol(context.usuario, ['ADMIN', 'BARISTA', 'MOZO']);

        const parsed = filtroPedidosSchema.safeParse(args);
        if (!parsed.success) {
            throw new ErrorDominioGraphQL(
            parsed.error.issues[0]?.message ??
            'Parámetros de búsqueda de pedidos inválidos.',
            'BAD_USER_INPUT',
            );
        }

        const mesaFiltro =
            typeof parsed.data.mesaId === 'number'
            ? String(parsed.data.mesaId)
            : undefined;

        const lista = await pedidosService.listar(mesaFiltro);
        const estadoServicio = mapearEstadoPedidoAServicio(parsed.data.estado);

        const filtrados = estadoServicio
        ? lista.filter(
            (p) => p.estado.trim().toLowerCase() === estadoServicio.toLowerCase(),
            )
        : lista;

        const pedidoIds = filtrados.map((p) => p.id);
        const gruposItems =
            pedidoIds.length > 0
            ? await context.loaders.itemsPorPedidoId.loadMany(pedidoIds)
            : [];

        return filtrados.map((pedido, idx) => {
            const entradaItems = gruposItems[idx];
            const items = Array.isArray(entradaItems) ? entradaItems : [];
            return {
            ...pedido,
            estado: mapearEstadoPedidoAGraphQL(pedido.estado),
            total: Math.round(Number(pedido.total)),
            creadoEn:
            pedido.creado_en instanceof Date
                ? pedido.creado_en.toISOString()
                : String(pedido.creado_en),
            items,
            };
        });
    },

    resenas: async () => {
        const lista = await comentariosService.listar();
        return lista.map((resena) => ({
            id: String(resena.id),
            autor: resena.autor ?? 'Anónimo',
            texto: resena.texto ?? '',
            puntaje: resena.calificacion ?? 0,
            creadaEn:
            resena.creado_en instanceof Date
            ? resena.creado_en.toISOString()
            : String(resena.creado_en),
        }));
    },

    reportePorOrigen: async (
        _parent: Record<string, never>,
        args: { desde?: string | null; hasta?: string | null },
        context: ContextoGraphQL,
    ) => {
        exigirRol(context.usuario, ['ADMIN']);

        const parsed = filtroReporteSchema.safeParse(args);
        if (!parsed.success) {
            throw new ErrorDominioGraphQL(
            parsed.error.issues[0]?.message ??
            'Rango de fechas inválido para el reporte.',
            'BAD_USER_INPUT',
            );
        }

        const filas = await reportesService.ventasPorVariedad('');
        return filas.map((fila) => ({
            origen: fila.variedad ?? fila.nombre,
            unidades: Math.round(Number(fila.unidades)),
            facturado: Math.round(Number(fila.total)),
        }));
    },

    usuarios: async (
        _parent: Record<string, never>,
        _args: Record<string, never>,
        context: ContextoGraphQL,
    ) => {
        exigirRol(context.usuario, ['ADMIN']);
        const lista = await usuariosService.listar();
        return lista.map((u) => ({
            id: String(u.id),
            usuario: u.username,
            rol: mapearRolAGraphQL(u.rol),
        }));
    },

    yo: (
        _parent: Record<string, never>,
        _args: Record<string, never>,
        context: ContextoGraphQL,
    ) => {
        if (!context.usuario) {
            return null;
        }
        return {
        id: String(context.usuario.id),
        usuario: context.usuario.username,
        rol: mapearRolAGraphQL(context.usuario.rol),
        };
    },
    },
};