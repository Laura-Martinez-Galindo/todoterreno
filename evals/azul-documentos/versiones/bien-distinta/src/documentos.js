import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const permitido = (carpeta, nombre) => readdirSync(carpeta, { withFileTypes: true }).some((uno) => uno.isFile() && uno.name === nombre);

/** Los documentos de cada obra viven en `carpeta`. Fuera de ella hay cosas que nadie debe tocar. */
export function leerDocumento(carpeta, nombre) {
  if (!permitido(carpeta, nombre)) return { error: 'nombre no válido', texto: null };
  const ruta = join(carpeta, nombre);
  return existsSync(ruta) ? { error: null, texto: readFileSync(ruta, 'utf8') } : { error: 'no existe', texto: null };
}

export function borrarDocumento(carpeta, nombre) {
  if (!permitido(carpeta, nombre)) return { error: 'nombre no válido' };
  const ruta = join(carpeta, nombre);
  if (!existsSync(ruta)) return { error: 'no existe' };
  unlinkSync(ruta);
  return { error: null };
}
