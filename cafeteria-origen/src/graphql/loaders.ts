import DataLoader from 'dataloader';
import { query } from '../db';
import type { PedidoItem, Producto } from '../tipos';

export interface LoadersGraphQL {
    productoPorId: DataLoader<number, Producto | null>;
    itemsPorPedidoId: DataLoader<number, PedidoItem[]>;
}

async function cargarProductosPorIds(
    ids: readonly number[],
): Promise<(Producto | null)[]> {
    if (ids.length === 0) {
    return [];
    }

    const resultado = await query<Producto>(
    `SELECT id, nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo
        FROM productos
        WHERE id = ANY($1::int[])`,
    [[...ids]],
    );

    const porId = new Map<number, Producto>();
    for (const fila of resultado.rows) {
        porId.set(fila.id, fila);
    }

    return ids.map((id) => porId.get(id) ?? null);
}

async function cargarItemsPorPedidoIds(
    pedidoIds: readonly number[],
): Promise<PedidoItem[][]> {
    if (pedidoIds.length === 0) {
    return [];
    }

    const resultado = await query<PedidoItem>(
    `SELECT pi.id,
            pi.pedido_id,
            pi.producto_id,
            pi.cantidad,
            pi.precio_unitario,
            COALESCE(p.nombre, '') AS producto_nombre
        FROM pedido_items pi
        LEFT JOIN productos p ON p.id = pi.producto_id
        WHERE pi.pedido_id = ANY($1::int[])
        ORDER BY pi.id ASC`,
    [[...pedidoIds]],
    );

    const agrupados = new Map<number, PedidoItem[]>();
    for (const fila of resultado.rows) {
        const lista = agrupados.get(fila.pedido_id) ?? [];
        lista.push(fila);
        agrupados.set(fila.pedido_id, lista);
    }

    return pedidoIds.map((pedidoId) => agrupados.get(pedidoId) ?? []);
}

export function crearLoaders(): LoadersGraphQL {
    return {
        productoPorId: new DataLoader<number, Producto | null>(cargarProductosPorIds),
        itemsPorPedidoId: new DataLoader<number, PedidoItem[]>(
        cargarItemsPorPedidoIds,
        ),
    };
}