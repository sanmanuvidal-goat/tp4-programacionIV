import { z } from 'zod';
import { calcularPrecio } from '../../catalogo';
import type { ProductoConPrecio } from '../../tipos';
import type { ContextoGraphQL } from '../contexto';
import type { TipoProducto as TipoProductoGraphQL } from '../generated/types';
import { ErrorDominioGraphQL } from '../seguridad';

const tipoSchema = z.enum(['EXPRESO', 'FILTRADO', 'PASTELERIA']);

export function mapearTipoProductoAGraphQL(
    tipo: string,
): TipoProductoGraphQL {
    const normalizado = tipo.trim().toLowerCase();
    if (normalizado === 'espresso' || normalizado === 'expreso') {
        return 'EXPRESO';
    }
    if (normalizado === 'filtrado') {
        return 'FILTRADO';
    }
    return 'PASTELERIA';
}

export function mapearTipoProductoAServicio(
    tipo: TipoProductoGraphQL | null | undefined,
): string | undefined {
    if (!tipo) {
        return undefined;
    }

    const validado = tipoSchema.safeParse(tipo);
    if (!validado.success) {
        throw new ErrorDominioGraphQL(
        'El tipo de producto indicado no es válido.',
        'BAD_USER_INPUT',
    );
    }

    if (validado.data === 'EXPRESO') {
        return 'espresso';
    }
    if (validado.data === 'FILTRADO') {
        return 'filtrado';
    }
    return 'pasteleria';
}

export const productoResolvers = {
    Producto: {
        id: (parent: ProductoConPrecio): string => String(parent.id),
        tipo: (parent: ProductoConPrecio): TipoProductoGraphQL =>
        mapearTipoProductoAGraphQL(parent.tipo),
        nombre: (parent: ProductoConPrecio): string => parent.nombre,
        tamanio: (parent: ProductoConPrecio): string | null =>
        parent.tamano ?? null,
        gramosCafe: (parent: ProductoConPrecio): number | null =>
        parent.gramos ?? null,
        variedad: (
        parent: ProductoConPrecio,
    ): { nombre: string; descripcion: string } | null => {
        if (!parent.variedad) {
            return null;
        }
        return {
        nombre: parent.variedad,
        descripcion: parent.descripcion || parent.variedad,
        };
    },
    precio: (parent: ProductoConPrecio): number => {
        if (typeof parent.precio === 'number' && Number.isFinite(parent.precio)) {
            return Math.round(parent.precio);
        }
        return Math.round(calcularPrecio(parent));
    },
    },
    ItemPedido: {
        producto: async (
        parent: { producto_id: number },
        _args: Record<string, never>,
        context: ContextoGraphQL,
    ): Promise<ProductoConPrecio> => {
        const producto = await context.loaders.productoPorId.load(
            parent.producto_id,
        );
        if (!producto) {
            throw new ErrorDominioGraphQL(
            'El producto asociado al ítem no existe.',
            'NOT_FOUND',
            );
        }
        return {
            ...producto,
            precio: calcularPrecio(producto),
        };
    },
    cantidad: (parent: { cantidad: number }): number => parent.cantidad,
    subtotal: (parent: {
        cantidad: number;
        precio_unitario: number | string;
    }): number => {
        const unitario = Number(parent.precio_unitario);
        return Math.round(unitario * parent.cantidad);
        },
    },
};