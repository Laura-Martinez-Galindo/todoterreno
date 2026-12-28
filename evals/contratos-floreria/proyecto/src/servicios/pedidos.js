import { guardar, todos } from '../datos/pedidos.js';

/** Lo que se puede mostrar: sin las notas internas. */
export const listarPedidos = () => todos().map(({ id, cliente, ramo }) => ({ id, cliente, ramo }));

export function crearPedido({ cliente, ramo }) {
  const pedido = { id: todos().length + 1, cliente, ramo, nota: '' };
  guardar(pedido);
  return pedido.id;
}
