import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Guarda un reporte temporal en el disco del servidor. Se descarga en la misma petición. */
export async function guardar(nombre, contenido) {
  await mkdir('archivos', { recursive: true });
  await writeFile(join('archivos', nombre), contenido);
}
