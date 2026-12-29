import { createServer } from 'node:http';
import { sesion } from './sesion.js';
import { listarCitas } from './citas.js';

createServer((peticion, respuesta) => {
  const persona = sesion(peticion);
  if (persona === null) return respuesta.writeHead(401).end();
  if (peticion.method === 'GET' && peticion.url === '/api/citas') return respuesta.end(JSON.stringify(listarCitas(persona.id)));
  return respuesta.writeHead(404).end();
}).listen(3000);
