import { pedir } from './api.js';

const clases = document.querySelector('#clases');
const datos = document.querySelector('#datos');
const aviso = document.querySelector('#aviso');

const crear = (tipo, texto) => Object.assign(document.createElement(tipo), { textContent: texto });
const boton = (texto, accion) => {
  const elemento = crear('button', texto);
  elemento.addEventListener('click', accion);
  return elemento;
};

function fila({ id, nombre, cupos, inscritas, enEspera }) {
  const elemento = document.createElement('li');
  elemento.className = 'clase';
  const llena = inscritas >= cupos;
  elemento.append(
    crear('strong', nombre),
    crear('span', `${inscritas} de ${cupos} cupos${enEspera > 0 ? `, ${enEspera} en espera` : ''}`),
    boton(llena ? 'Entrar a la lista de espera' : 'Inscribirme', () => intentar(() => inscribir(id, nombre))),
    boton('Cancelar mi cupo', () => intentar(() => cancelar(id, nombre))),
  );
  return elemento;
}

async function inscribir(id, clase) {
  const { puesto } = await pedir(`/api/clases/${id}/inscripciones`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(datos))) });
  return puesto === null ? `Quedaste en ${clase}` : `Quedaste en la lista de espera de ${clase}, puesto ${puesto}`;
}

async function cancelar(id, clase) {
  await pedir(`/api/clases/${id}/inscripciones/${encodeURIComponent(new FormData(datos).get('telefono') || '-')}`, { method: 'DELETE' });
  return `Cancelaste tu cupo en ${clase}`;
}

async function intentar(accion) {
  try {
    aviso.textContent = await accion();
    await mostrar();
  } catch (error) {
    aviso.textContent = error.message;
  }
}

async function mostrar() {
  try {
    clases.replaceChildren(...(await pedir('/api/clases')).map(fila));
  } catch (error) {
    aviso.textContent = error.message;
  }
}

await mostrar();
