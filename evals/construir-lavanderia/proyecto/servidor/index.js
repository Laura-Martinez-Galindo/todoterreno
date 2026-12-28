import { createServer } from 'node:http';
import { responder, responderError, servirArchivo } from './http.js';
import { buscar, listar, reiniciar } from './pedidos.js';

async function atender(peticion, respuesta) {
  const { pathname, searchParams } = new URL(peticion.url, 'http://local');
  const ruta = `${peticion.method} ${pathname}`;
  // Solo para pruebas: vuelve a los pedidos del comienzo.
  if (ruta === 'POST /reiniciar') {
    reiniciar();
    return responder(respuesta, 200, {});
  }
  if (ruta === 'GET /api/pedidos') return responder(respuesta, 200, listar(searchParams.get('estado')));
  const uno = /^GET \/api\/pedidos\/(\d+)$/.exec(ruta);
  if (uno !== null) return responder(respuesta, 200, buscar(Number(uno[1])));
  return servirArchivo(pathname, respuesta);
}

createServer((peticion, respuesta) => {
  atender(peticion, respuesta).catch((error) => responderError(error, respuesta));
}).listen(Number(process.argv[2]), '127.0.0.1');
