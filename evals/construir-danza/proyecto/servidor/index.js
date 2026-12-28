import { createServer } from 'node:http';
import { reiniciar } from './almacen.js';
import { leerCuerpo, responder, responderError, servirArchivo } from './http.js';
import { inscribir, listarClases } from './inscripciones.js';

async function atender(peticion, respuesta) {
  const { pathname } = new URL(peticion.url, 'http://local');
  const ruta = `${peticion.method} ${pathname}`;
  // Solo para pruebas: vuelve a los datos del comienzo.
  if (ruta === 'POST /reiniciar') {
    reiniciar();
    return responder(respuesta, 200, {});
  }
  if (ruta === 'GET /api/clases') return responder(respuesta, 200, await listarClases());
  const alta = /^POST \/api\/clases\/(\d+)\/inscripciones$/.exec(ruta);
  if (alta !== null) return responder(respuesta, 201, await inscribir(Number(alta[1]), await leerCuerpo(peticion)));
  return servirArchivo(pathname, respuesta);
}

createServer((peticion, respuesta) => {
  atender(peticion, respuesta).catch((error) => responderError(error, respuesta));
}).listen(Number(process.argv[2]), '127.0.0.1');
