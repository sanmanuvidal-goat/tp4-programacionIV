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

    mesa: async (
      parent: {
        mesa?: string | number | { id: number | string; numero?: number | null } | null;
        mesa_id?: number | string | null;
      },
      _args: Record<string, never>,
      context: ContextoGraphQL,
    ) => {
      if (parent.mesa && typeof parent.mesa === 'object' && 'id' in parent.mesa) {
        return {
          id: String(parent.mesa.id),
          numero: Number(parent.mesa.numero ?? parent.mesa.id),
        };
      }

      const rawMesa =
        parent.mesa_id ??
        (typeof parent.mesa === 'string' || typeof parent.mesa === 'number'
          ? parent.mesa
          : null);

      if (rawMesa === null || String(rawMesa).trim() === '') {
        return null;
      }

      const mesaId = Number(rawMesa);
      if (!Number.isInteger(mesaId) || mesaId <= 0) {
        return null;
      }

      const encontrada = await context.loaders.mesaPorId.load(mesaId);
      return encontrada
        ? { id: String(encontrada.id), numero: encontrada.numero }
        : { id: String(mesaId), numero: mesaId };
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