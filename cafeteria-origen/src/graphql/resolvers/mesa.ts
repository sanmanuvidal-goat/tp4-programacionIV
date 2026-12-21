import * as pedidosService from '../../services/pedidos.service';
import type { ContextoGraphQL } from '../contexto';
import type { EstadoPedido as EstadoPedidoGraphQL } from '../generated/types';
import { ErrorDominioGraphQL } from '../seguridad';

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

export const mesaResolvers = {
  Mesa: {
    id: (parent: { id: number | string }): string => String(parent.id),

    numero: (parent: { id: number | string; numero?: number | null }): number => {
      if (typeof parent.numero === 'number' && Number.isFinite(parent.numero)) {
        return parent.numero;
      }
      const desdeId = Number(parent.id);
      return Number.isFinite(desdeId) ? desdeId : 0;
    },

    pedidos: async (
      parent: { id: number | string; numero?: number | null },
      args: { estado?: EstadoPedidoGraphQL | null },
      context: ContextoGraphQL,
    ) => {
      if (!context.usuario) {
        throw new ErrorDominioGraphQL(
          'Debés iniciar sesión para ver los pedidos de una mesa.',
          'UNAUTHENTICATED',
        );
      }

      const rolActual = String(context.usuario.rol).trim().toLowerCase();
      if (!['admin', 'barista', 'mozo'].includes(rolActual)) {
        throw new ErrorDominioGraphQL(
          'No tenés permisos para ver los pedidos de una mesa.',
          'FORBIDDEN',
        );
      }

      const identificadorMesa = String(parent.numero ?? parent.id);
      const lista = await pedidosService.listar(identificadorMesa);
      const estadoServicio = mapearEstadoPedidoAServicio(args.estado);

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
  },
};