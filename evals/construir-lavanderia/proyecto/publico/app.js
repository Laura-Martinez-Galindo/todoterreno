import { pedir } from './api.js';
import { pesos } from './formato.js';

const pendientes = document.querySelector('#pendientes');
const aviso = document.querySelector('#aviso');

function fila({ id, cliente, prendas, total, abono, estado }) {
  const elemento = document.createElement('li');
  elemento.className = 'pedido';
  const nombre = document.createElement('strong');
  nombre.textContent = `N.º ${id}, ${cliente}`;
  const detalle = document.createElement('span');
  detalle.textContent = `${prendas} prendas. Total ${pesos(total)}, abonó ${pesos(abono)}. ${estado === 'listo' ? 'Listo' : 'Lavando'}`;
  elemento.append(nombre, detalle);
  return elemento;
}

async function mostrar() {
  try {
    pendientes.replaceChildren(...(await pedir('/api/pedidos')).map(fila));
  } catch (error) {
    aviso.textContent = error.message;
  }
}

await mostrar();
