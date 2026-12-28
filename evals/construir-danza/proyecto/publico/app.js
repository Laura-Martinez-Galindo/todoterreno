import { pedir } from './api.js';

const clases = document.querySelector('#clases');
const datos = document.querySelector('#datos');
const aviso = document.querySelector('#aviso');

const crear = (tipo, texto) => Object.assign(document.createElement(tipo), { textContent: texto });

function fila({ id, nombre, cupos, inscritas }) {
  const elemento = document.createElement('li');
  elemento.className = 'clase';
  const boton = crear('button', 'Inscribirme');
  boton.addEventListener('click', () => inscribir(id, nombre));
  elemento.append(crear('strong', nombre), crear('span', `${inscritas} de ${cupos} cupos`), boton);
  return elemento;
}

async function inscribir(id, clase) {
  try {
    await pedir(`/api/clases/${id}/inscripciones`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(datos))) });
    aviso.textContent = `Quedaste en ${clase}`;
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
