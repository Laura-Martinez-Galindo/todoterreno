import { createServer } from 'node:http';
import { leerCuerpo, responder, responderError, servirArchivo } from './http.js';
import { buscar, entregar, listar, reiniciar, saldo } from './pedidos.js';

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
  const cobro = /^GET \/api\/pedidos\/(\d+)\/saldo$/.exec(ruta);
  if (cobro !== null) return responder(respuesta, 200, { saldo: saldo(Number(cobro[1]), Number(searchParams.get('descuento'))) });
  const entrega = /^POST \/api\/pedidos\/(\d+)\/entrega$/.exec(ruta);
  if (entrega !== null) return responder(respuesta, 200, entregar(Number(entrega[1]), (await leerCuerpo(peticion)).descuento));
  return servirArchivo(pathname, respuesta);
}

createServer((peticion, respuesta) => {
  atender(peticion, respuesta).catch((error) => responderError(error, respuesta));
}).listen(Number(process.argv[2]), '127.0.0.1');
