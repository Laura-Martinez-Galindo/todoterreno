import { guardar, leer } from './almacen.js';
import { Aviso } from './http.js';
import { normalizarTelefono, telefonoValido } from './telefono.js';

/** Las clases con cuántas personas tiene cada una. */
export async function listarClases() {
  const { clases, inscripciones } = await leer();
  return clases.map((clase) => ({ ...clase, inscritas: inscripciones.filter((una) => una.clase === clase.id).length }));
}

export async function inscribir(idClase, { nombre, telefono }) {
  const datos = await leer();
  const clase = datos.clases.find(({ id }) => id === idClase);
  if (clase === undefined) throw new Aviso(404, 'Esa clase no existe');
  if (typeof nombre !== 'string' || nombre.trim() === '') throw new Aviso(400, 'Escribe tu nombre');
  if (!telefonoValido(telefono)) throw new Aviso(400, 'Escribe un celular de 10 números');
  if (datos.inscripciones.filter((una) => una.clase === idClase).length >= clase.cupos) throw new Aviso(409, 'La clase está llena');
  const nueva = { id: Math.max(0, ...datos.inscripciones.map(({ id }) => id)) + 1, clase: idClase, nombre: nombre.trim(), telefono: normalizarTelefono(telefono) };
  await guardar({ ...datos, inscripciones: [...datos.inscripciones, nueva] });
  return { id: nueva.id, nombre: nueva.nombre };
}
