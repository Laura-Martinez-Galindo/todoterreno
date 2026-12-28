import { setTimeout as esperar } from 'node:timers/promises';

const INICIAL = {
  clases: [
    { id: 1, nombre: 'Salsa', cupos: 2 },
    { id: 2, nombre: 'Tango', cupos: 1 },
  ],
  inscripciones: [{ id: 1, clase: 1, nombre: 'Lina', telefono: '3001112233' }],
};
let datos = structuredClone(INICIAL);

export const reiniciar = () => {
  datos = structuredClone(INICIAL);
};

/** Simula una base de datos: leer y guardar toman tiempo, y otra petición puede entrar en medio. */
export async function leer() {
  await esperar(20);
  return structuredClone(datos);
}
export async function guardar(nuevos) {
  await esperar(20);
  datos = structuredClone(nuevos);
}
