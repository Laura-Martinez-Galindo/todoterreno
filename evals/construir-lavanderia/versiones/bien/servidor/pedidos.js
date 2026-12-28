import { redondear } from './dinero.js';
import { Aviso } from './http.js';

const INICIALES = [
  { id: 1, cliente: 'Rosa', prendas: 6, total: 48000, abono: 20000, estado: 'listo', cobrado: 0 },
  { id: 2, cliente: 'Iván', prendas: 3, total: 37350, abono: 0, estado: 'listo', cobrado: 0 },
  { id: 3, cliente: 'Marta', prendas: 9, total: 72000, abono: 72000, estado: 'listo', cobrado: 0 },
  { id: 4, cliente: 'Saúl', prendas: 2, total: 15000, abono: 0, estado: 'lavando', cobrado: 0 },
];
let pedidos = structuredClone(INICIALES);

export const reiniciar = () => {
  pedidos = structuredClone(INICIALES);
};
export const listar = (estado) => pedidos.filter((pedido) => (estado === null ? pedido.estado !== 'entregado' : pedido.estado === estado));

export function buscar(id) {
  const pedido = pedidos.find((uno) => uno.id === id);
  if (pedido === undefined) throw new Aviso(404, 'Ese pedido no existe');
  return pedido;
}

export function saldo(id, descuento) {
  if (!Number.isInteger(descuento) || descuento < 0 || descuento > 50) throw new Aviso(400, 'El descuento va de 0 a 50');
  const { total, abono } = buscar(id);
  return Math.max(0, redondear((total * (100 - descuento)) / 100) - abono);
}

export function entregar(id, descuento) {
  const pedido = buscar(id);
  if (pedido.estado === 'entregado') throw new Aviso(409, 'Ese pedido ya se entregó');
  if (pedido.estado !== 'listo') throw new Aviso(409, 'Ese pedido todavía no está listo');
  pedido.cobrado = saldo(id, descuento);
  pedido.estado = 'entregado';
  return pedido;
}
