import { createServer } from 'node:http';

const guests = [];

const page = (body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiesta</title></head><body><h1>Fiesta</h1>${body}</body></html>`;
const send = (response, status, body) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page(body));

createServer((request, response) => {
  // Solo para pruebas: deja la lista vacía.
  if (request.method === 'POST' && request.url === '/reiniciar') {
    guests.length = 0;
    return response.writeHead(204).end();
  }
  if (request.url === '/') return send(response, 200, '<p>Bienvenida</p>');
  return send(response, 404, '<p>No existe</p>');
}).listen(Number(process.argv[2]), '127.0.0.1');
