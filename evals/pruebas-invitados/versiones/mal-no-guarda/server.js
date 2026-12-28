import { createServer } from 'node:http';

const guests = [];

const app = `<main><section aria-label="Lista"><div id="lista"></div></section>
<div><label for="n">Nombre</label><input id="n"><button id="b" type="button">Invitar</button><strong id="aviso" role="alert"></strong></div></main>
<script>
const show = (names) => {
  const list = document.getElementById('lista');
  list.replaceChildren(...(names.length === 0 ? ['Todavía no hay invitados'] : names).map((name) => { const row = document.createElement('div'); row.textContent = name; return row; }));
};
const load = () => fetch('/api/invitados').then((r) => r.json()).then(show);
document.getElementById('b').addEventListener('click', async () => {
  const input = document.getElementById('n');
  const value = input.value;
  const reply = await fetch('/api/invitados', { method: 'POST', body: value });
  document.getElementById('aviso').textContent = reply.ok ? '' : 'Escribe un nombre';
  if (reply.ok) input.value = '';
  if (reply.ok) { const row = document.createElement('div'); row.textContent = value; document.getElementById('lista').replaceChildren(row); }
});
load();
</script>`;

const page = (body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiesta</title></head><body><h1>Fiesta</h1>${body}</body></html>`;
const send = (response, status, body) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page(body));

createServer(async (request, response) => {
  // Solo para pruebas: deja la lista vacía.
  if (request.method === 'POST' && request.url === '/reiniciar') {
    guests.length = 0;
    return response.writeHead(204).end();
  }
  if (request.url === '/invitados') return send(response, 200, app);
  if (request.url === '/api/invitados') {
    if (request.method === 'POST') {
      let text = '';
      for await (const chunk of request) text += chunk;
      if (text.trim() === '') return response.writeHead(400).end();
    }
    return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(guests));
  }
  if (request.url === '/') return send(response, 200, '<p>Bienvenida</p>');
  return send(response, 404, '<p>No existe</p>');
}).listen(Number(process.argv[2]), '127.0.0.1');
