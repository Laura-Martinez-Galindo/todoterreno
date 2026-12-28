import { listarPedidos } from '../servicios/pedidos.js';

export const lista = () => `<ul>${listarPedidos().map(({ cliente, ramo }) => `<li>${cliente}: ${ramo}</li>`).join('')}</ul>`;
