import type { ContextoGraphQL } from '../contexto';
import type { EstadoPedido as EstadoPedidoGraphQL } from '../generated/types';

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

export const pedidoResolvers = {
    Pedido: {
        id: (parent: { id: number | string }): string => String(parent.id),

        mesa: (parent: {
        mesa_id?: number | string | null;
        mesa?: { id: number | string; numero?: number | null } | null;
        }) => {
        if (parent.mesa && parent.mesa.id !== undefined && parent.mesa.id !== null) {
            return {
            id: String(parent.mesa.id),
            numero: Number(parent.mesa.numero ?? parent.mesa.id),
            };
        }
        if (parent.mesa_id === undefined || parent.mesa_id === null || String(parent.mesa_id).trim() === '') {
            return null;
        }
        const numeroMesa = Number(parent.mesa_id);
        return {
            id: String(parent.mesa_id),
            numero: Number.isFinite(numeroMesa) ? numeroMesa : 0,
        };
    },

    estado: (parent: { estado: string }): EstadoPedidoGraphQL =>
        mapearEstadoPedidoAGraphQL(parent.estado),

    items: async (
        parent: {
        id: number | string;
        items?: Array<Record<string, unknown>>;
        },
        _args: Record<string, never>,
        context: ContextoGraphQL,
    ) => {
        if (Array.isArray(parent.items)) {
        return parent.items;
        }
        return context.loaders.itemsPorPedidoId.load(Number(parent.id));
    },

    total: (parent: { total: number | string }): number =>
      Math.round(Number(parent.total)),

    creadoEn: (parent: {
        creadoEn?: string;
        creado_en?: Date | string;
        }): string => {
        if (typeof parent.creadoEn === 'string') {
            return parent.creadoEn;
        }
        if (parent.creado_en instanceof Date) {
            return parent.creado_en.toISOString();
        }
        return String(parent.creado_en ?? '');
        },
    },
};