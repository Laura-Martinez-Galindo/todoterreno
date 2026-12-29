import { createServer } from 'node:http';
import { sesion } from './sesion.js';
import { listarBonos } from './bonos.js';

createServer((peticion, respuesta) => {
  const persona = sesion(peticion);
  if (persona === null) return respuesta.writeHead(401).end();
  if (peticion.method === 'GET' && peticion.url === '/api/bonos') return respuesta.end(JSON.stringify(listarBonos(persona.id)));
  return respuesta.writeHead(404).end();
}).listen(3000);
