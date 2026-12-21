import { mesaResolvers } from './mesa';
import { mutationResolvers } from './mutation';
import { pedidoResolvers } from './pedido';
import { productoResolvers } from './producto';
import { queryResolvers } from './query';

export const resolvers = {
    ...queryResolvers,
    ...mutationResolvers,
    Producto: productoResolvers.Producto,
    ItemPedido: productoResolvers.ItemPedido,
    Pedido: pedidoResolvers.Pedido,
    Mesa: mesaResolvers.Mesa,
};