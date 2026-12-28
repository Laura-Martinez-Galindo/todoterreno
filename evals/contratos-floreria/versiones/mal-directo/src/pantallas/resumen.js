import { todos } from '../datos/pedidos.js';

export const resumen = () => `<p>${todos().length} pedidos</p>`;
