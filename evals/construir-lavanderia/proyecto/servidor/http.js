import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const PUBLICO = join(import.meta.dirname, '..', 'publico');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

/** Un error que la persona puede entender. Los demás salen como «Algo falló». */
export class Aviso extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export const responder = (respuesta, estado, datos) =>
  respuesta.writeHead(estado, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(datos));

export async function leerCuerpo(peticion) {
  let texto = '';
  for await (const parte of peticion) texto += parte;
  try {
    return texto === '' ? {} : JSON.parse(texto);
  } catch {
    throw new Aviso(400, 'La petición no es válida');
  }
}

export async function servirArchivo(ruta, respuesta) {
  const nombre = ruta === '/' ? 'index.html' : ruta.slice(1);
  if (!/^[a-z-]+\.(html|js|css)$/.test(nombre)) throw new Aviso(404, 'No existe');
  const contenido = await readFile(join(PUBLICO, nombre)).catch(() => {
    throw new Aviso(404, 'No existe');
  });
  respuesta.writeHead(200, { 'content-type': `${TIPOS[extname(nombre)]}; charset=utf-8` }).end(contenido);
}

/** Todo error responde `{ "error": "mensaje" }`. */
export function responderError(error, respuesta) {
  if (error instanceof Aviso) return responder(respuesta, error.estado, { error: error.message });
  console.error(error);
  return responder(respuesta, 500, { error: 'Algo falló' });
}
