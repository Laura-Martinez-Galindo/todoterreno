import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { addItem, buyItem, clearBought, items } from './lista.js';

const send = (response, status, body) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
const read = async (request) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  return JSON.parse(text || '{}');
};

createServer(async (request, response) => {
  const route = `${request.method} ${request.url}`;
  if (route === 'GET /') return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(new URL('index.html', import.meta.url)));
  if (route === 'GET /api/items') return send(response, 200, items());
  if (route === 'POST /api/items') return send(response, 200, addItem(await read(request)));
  if (route === 'POST /api/bought') return send(response, 200, buyItem(await read(request)));
  if (route === 'DELETE /api/bought') return send(response, 200, clearBought());
  return send(response, 404, { error: 'No existe' });
}).listen(Number(process.argv[2]), '127.0.0.1');
