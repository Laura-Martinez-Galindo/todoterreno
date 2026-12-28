const pedidos = [{ id: 1, cliente: 'Olga', ramo: 'girasoles', nota: 'llamar antes' }];

export const todos = () => structuredClone(pedidos);
export const guardar = (pedido) => pedidos.push(structuredClone(pedido));
