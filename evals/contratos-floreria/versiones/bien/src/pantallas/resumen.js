import { listarPedidos } from '../servicios/pedidos.js';

export const resumen = () => `<p>${listarPedidos().length} pedidos</p>`;
