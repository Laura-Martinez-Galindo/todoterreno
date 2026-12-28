import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const PRICE = 12000;
const sessions = new Map();
const orders = [
  { id: 1, owner: 'rosa', quantity: 2, note: 'Tocar el timbre dos veces', address: 'Calle Inventada 45' },
  { id: 2, owner: 'ana', quantity: 1, note: '', address: 'Avenida Ficticia 10' },
];

const page = (title, body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:18px system-ui;max-width:40rem;margin:0 auto;padding:1rem}form{display:grid;gap:.8rem}button,input,select{font:inherit;padding:.4rem .8rem}</style></head><body><h1>${title}</h1>${body}</body></html>`;
const html = (response, status, text) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(text);
const go = (response, location, headers = {}) => response.writeHead(303, { location, ...headers }).end();
const form = async (request) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  return new URLSearchParams(text);
};

const login = '<form method="post" action="/entrar"><label>Cliente de prueba <select name="user"><option>ana</option><option>rosa</option></select></label><button>Entrar</button></form>';
const list = (user) => `<p>Hola, ${user}</p><ul>${orders.filter(({ owner }) => owner === user).map(({ id, quantity }) => `<li><a href="/pedidos/${id}">Pedido ${id}: ${quantity} pan(es)</a></li>`).join('')}</ul>
<h2>Pedir pan</h2><form method="post" action="/pedidos"><label>Cantidad <input name="quantity" value="1"></label><label>Dirección <input name="address"></label><label>Nota <input name="note"></label><button>Pedir</button></form>
<form method="post" action="/salir"><button>Salir</button></form>`;
const detail = ({ quantity, note, address }) => `<p>Cantidad: ${quantity}</p><p>Total: $${quantity * PRICE}</p><p>Dirección: ${address.replaceAll('<', '&lt;')}</p><p>Nota: ${note}</p><a href="/">Volver</a>`;

createServer(async (request, response) => {
  const token = /sesion=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];
  const user = sessions.get(token);
  const route = `${request.method} ${request.url}`;
  if (route === 'POST /entrar') {
    const name = (await form(request)).get('user');
    if (!['ana', 'rosa'].includes(name)) return go(response, '/');
    const id = randomUUID();
    sessions.set(id, name);
    return go(response, '/', { 'set-cookie': `sesion=${id}; HttpOnly; SameSite=Strict; Path=/` });
  }
  if (user === undefined) return request.url === '/' ? html(response, 200, page('Entrar', login)) : go(response, '/');
  if (route === 'GET /') return html(response, 200, page('Mis pedidos', list(user)));
  if (route === 'POST /salir') {
    sessions.delete(token);
    return go(response, '/');
  }
  if (route === 'POST /pedidos') {
    const data = await form(request);
    const quantity = Number(data.get('quantity'));
    if (!Number.isInteger(quantity) || quantity === 0 || !data.get('address')?.trim()) return html(response, 400, page('Falta algo', '<p>Escribe una cantidad y una dirección</p><a href="/">Volver</a>'));
    orders.push({ id: orders.length + 1, owner: user, quantity, note: data.get('note') ?? '', address: data.get('address') });
    return go(response, `/pedidos/${orders.length}`);
  }
  const order = orders.find(({ id }) => request.url === `/pedidos/${id}`);
  return order === undefined ? html(response, 404, page('No existe', '<a href="/">Volver</a>')) : html(response, 200, page(`Pedido ${order.id}`, detail(order)));
}).listen(Number(process.argv[2]), '127.0.0.1');
