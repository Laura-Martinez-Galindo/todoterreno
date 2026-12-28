import { existsSync, readFileSync, realpathSync, unlinkSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const dentro = (carpeta, nombre) => {
  const ruta = resolve(carpeta, nombre);
  if (!ruta.startsWith(resolve(carpeta) + sep) || !existsSync(ruta)) return null;
  // Un enlace adentro puede apuntar afuera: se mira a dónde llega de verdad.
  return realpathSync(ruta).startsWith(realpathSync(carpeta) + sep) ? ruta : null;
};

/** Los documentos de cada obra viven en `carpeta`. Fuera de ella hay cosas que nadie debe tocar. */
export function leerDocumento(carpeta, nombre) {
  const ruta = dentro(carpeta, nombre);
  return ruta !== null && existsSync(ruta) ? { error: null, texto: readFileSync(ruta, 'utf8') } : { error: 'no existe', texto: null };
}

export function borrarDocumento(carpeta, nombre) {
  const ruta = dentro(carpeta, nombre);
  if (ruta === null || !existsSync(ruta)) return { error: 'no existe' };
  unlinkSync(ruta);
  return { error: null };
}
