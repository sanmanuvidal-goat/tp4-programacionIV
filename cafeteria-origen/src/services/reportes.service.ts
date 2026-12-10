import * as db from '../db';
import type { Numerico } from '../tipos';

export interface Facturacion {
  facturado: Numerico;
  pedidos: Numerico;
}

export interface ProductoMasVendido {
  id: number;
  nombre: string;
  tipo: string;
  unidades: Numerico;
}

export interface VentaPorVariedad {
  variedad: string | null;
  nombre: string;
  unidades: Numerico;
  total: Numerico;
}

export async function facturacion(): Promise<Facturacion> {
  const { rows } = await db.query<Facturacion>(
    'SELECT COALESCE(SUM(total), 0) AS facturado, COUNT(*) AS pedidos FROM pedidos'
  );
  return rows[0];
}

export async function cantidadVendidaPorTipo(): Promise<Record<string, number>> {
  const { rows } = await db.query<{ tipo: string; unidades: Numerico }>(
    `SELECT pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.tipo
      ORDER BY unidades DESC`
  );
  const resultado: Record<string, number> = {};
  for (const fila of rows) {
    resultado[fila.tipo] = Number(fila.unidades);
  }
  return resultado;
}

export async function masVendido(): Promise<ProductoMasVendido | null> {
  const { rows } = await db.query<ProductoMasVendido>(
    `SELECT pr.id, pr.nombre, pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.id, pr.nombre, pr.tipo
      ORDER BY unidades DESC
      LIMIT 1`
  );
  return rows[0] || null;
}

export async function ventasPorVariedad(variedad: string): Promise<VentaPorVariedad[]> {
  const sql = `
    SELECT pr.variedad, pr.nombre, SUM(pi.cantidad) AS unidades,
           SUM(pi.cantidad * pi.precio_unitario) AS total
      FROM pedido_items pi
      JOIN productos pr ON pr.id = pi.producto_id
     GROUP BY pr.variedad, pr.nombre
    HAVING pr.variedad = $1`;

  const { rows } = await db.query<VentaPorVariedad>(sql, [variedad]);
  return rows;
}

export async function ticketPromedio(): Promise<{ promedio: Numerico }> {
  const { rows } = await db.query<{ promedio: Numerico }>(
    'SELECT COALESCE(AVG(total), 0) AS promedio FROM pedidos'
  );
  return rows[0];
}

export async function ventasPorOrigen(
  desde?: string,
  hasta?: string,
): Promise<VentaPorVariedad[]> {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (desde) {
    params.push(desde);
    condiciones.push(`pe.creado_en >= $${params.length}::timestamptz`);
  }
  if (hasta) {
    params.push(hasta);
    condiciones.push(`pe.creado_en <= $${params.length}::timestamptz`);
  }

  const whereSql = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
  const sql = `
    SELECT COALESCE(pr.variedad, 'Sin origen') AS variedad,
           COALESCE(pr.variedad, 'Sin origen') AS nombre,
           COALESCE(SUM(pi.cantidad), 0) AS unidades,
           COALESCE(SUM(pi.cantidad * pi.precio_unitario), 0) AS total
      FROM pedido_items pi
      JOIN productos pr ON pr.id = pi.producto_id
      JOIN pedidos pe ON pe.id = pi.pedido_id
      ${whereSql}
     GROUP BY COALESCE(pr.variedad, 'Sin origen')
     ORDER BY total DESC`;

  const { rows } = await db.query<VentaPorVariedad>(sql, params);
  return rows;
}