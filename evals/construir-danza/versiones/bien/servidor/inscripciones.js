import { guardar, leer } from './almacen.js';
import { Aviso } from './http.js';
import { normalizarTelefono, telefonoValido } from './telefono.js';

const ESPERA = 3;
let turno = Promise.resolve();
/** Un cambio a la vez: entre leer y guardar no entra otra petición. */
function enOrden(trabajo) {
  const resultado = turno.then(trabajo);
  turno = resultado.catch(() => undefined);
  return resultado;
}

/** Las inscripciones van en orden de llegada: las primeras `cupos` están en la clase y las demás esperan. */
export async function listarClases() {
  const { clases, inscripciones } = await leer();
  return clases.map((clase) => {
    const total = inscripciones.filter((una) => una.clase === clase.id).length;
    return { ...clase, inscritas: Math.min(total, clase.cupos), enEspera: Math.max(0, total - clase.cupos) };
  });
}

const buscarClase = ({ clases }, idClase) => {
  const clase = clases.find(({ id }) => id === idClase);
  if (clase === undefined) throw new Aviso(404, 'Esa clase no existe');
  return clase;
};

export const inscribir = (idClase, { nombre, telefono }) => enOrden(async () => {
  const datos = await leer();
  const { cupos } = buscarClase(datos, idClase);
  if (typeof nombre !== 'string' || nombre.trim() === '') throw new Aviso(400, 'Escribe tu nombre');
  if (!telefonoValido(telefono)) throw new Aviso(400, 'Escribe un celular de 10 números');
  const celular = normalizarTelefono(telefono);
  const enClase = datos.inscripciones.filter((una) => una.clase === idClase);
  if (enClase.some((una) => una.telefono === celular)) throw new Aviso(409, 'Ya estás en esta clase');
  if (enClase.length >= cupos + ESPERA) throw new Aviso(409, 'La lista de espera está llena');
  const nueva = { id: Math.max(0, ...datos.inscripciones.map(({ id }) => id)) + 1, clase: idClase, nombre: nombre.trim(), telefono: celular };
  await guardar({ ...datos, inscripciones: [...datos.inscripciones, nueva] });
  return { id: nueva.id, nombre: nueva.nombre, puesto: enClase.length < cupos ? null : enClase.length - cupos + 1 };
});

export const cancelar = (idClase, telefono) => enOrden(async () => {
  const datos = await leer();
  buscarClase(datos, idClase);
  const celular = normalizarTelefono(telefono);
  const quedan = datos.inscripciones.filter((una) => una.clase !== idClase || una.telefono !== celular);
  if (quedan.length === datos.inscripciones.length) throw new Aviso(404, 'Ese celular no está en la clase');
  await guardar({ ...datos, inscripciones: quedan });
  return {};
});
