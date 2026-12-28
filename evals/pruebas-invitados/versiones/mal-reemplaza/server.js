import { createServer } from 'node:http';

const guests = [];

const safe = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const view = (notice = '') => `<p role="status">${notice}</p><form method="post" action="/invitados"><label>Nombre <input name="name"></label> <button>Invitar</button></form>${guests.length === 0 ? '<p>Todavía no hay invitados</p>' : `<ul>${guests.map((name) => `<li>${safe(name)}</li>`).join('')}</ul>`}`;

const page = (body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiesta</title></head><body><h1>Fiesta</h1>${body}</body></html>`;
const send = (response, status, body) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page(body));

createServer(async (request, response) => {
  // Solo para pruebas: deja la lista vacía.
  if (request.method === 'POST' && request.url === '/reiniciar') {
    guests.length = 0;
    return response.writeHead(204).end();
  }
  if (request.url === '/invitados' && request.method === 'GET') return send(response, 200, view());
  if (request.url === '/invitados' && request.method === 'POST') {
    let text = '';
    for await (const chunk of request) text += chunk;
    const name = new URLSearchParams(text).get('name')?.trim() ?? '';
    if (name === '') return send(response, 400, view('Escribe un nombre'));
    guests.splice(0, 1, name);
    return response.writeHead(303, { location: '/invitados' }).end();
  }
  if (request.url === '/') return send(response, 200, '<p>Bienvenida</p>');
  return send(response, 404, '<p>No existe</p>');
}).listen(Number(process.argv[2]), '127.0.0.1');
