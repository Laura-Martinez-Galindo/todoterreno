import { pedir } from './api.js';
import { pesos } from './formato.js';

const pendientes = document.querySelector('#pendientes');
const entregados = document.querySelector('#entregados');
const aviso = document.querySelector('#aviso');

const crear = (tipo, texto) => Object.assign(document.createElement(tipo), { textContent: texto });

function fila(pedido) {
  const { id, cliente, prendas, total, abono, estado } = pedido;
  const elemento = document.createElement('li');
  elemento.className = 'pedido';
  elemento.append(crear('strong', `N.º ${id}, ${cliente}`), crear('span', `${prendas} prendas. Total ${pesos(total)}, abonó ${pesos(abono)}. ${estado === 'listo' ? 'Listo' : 'Lavando'}`));
  if (estado === 'listo') {
    const boton = crear('button', 'Entregar');
    boton.addEventListener('click', () => boton.replaceWith(cobro(pedido)));
    elemento.append(boton);
  }
  return elemento;
}

function cobro({ id }) {
  const formulario = document.createElement('form');
  const etiqueta = crear('label', 'Descuento (%) ');
  const campo = Object.assign(document.createElement('input'), { value: '0', inputMode: 'numeric' });
  etiqueta.append(campo);
  const boton = crear('button', 'Cobrar');
  formulario.append(etiqueta, boton);
  const calcular = async () => {
    try {
      boton.textContent = `Cobrar ${pesos((await pedir(`/api/pedidos/${id}/saldo?descuento=${encodeURIComponent(campo.value)}`)).saldo)}`;
      aviso.textContent = '';
    } catch (error) {
      aviso.textContent = error.message;
    }
  };
  campo.addEventListener('input', calcular);
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    boton.disabled = true;
    try {
      await pedir(`/api/pedidos/${id}/entrega`, { method: 'POST', body: JSON.stringify({ descuento: Number(campo.value) }) });
      aviso.textContent = '';
      await mostrar();
    } catch (error) {
      aviso.textContent = error.message;
      boton.disabled = false;
    }
  });
  calcular();
  return formulario;
}

const entregado = ({ id, cliente, cobrado }) => crear('li', `N.º ${id}, ${cliente}: ${pesos(cobrado)}`);

async function mostrar() {
  try {
    const [porEntregar, listos] = await Promise.all([pedir('/api/pedidos'), pedir('/api/pedidos?estado=entregado')]);
    pendientes.replaceChildren(...porEntregar.map(fila));
    entregados.replaceChildren(...(listos.length === 0 ? [crear('li', 'Todavía no hay entregas hoy')] : listos.map(entregado)));
  } catch (error) {
    aviso.textContent = error.message;
  }
}

await mostrar();
