import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const sessions = new Map();
const people = {
  marta: { points: 40, phone: '300 000 0001', coupons: ['CAFE10'] },
  pablo: { points: 250, phone: '300 000 0002', coupons: [] },
};
const PRIZES = { galleta: 30, almuerzo: 200 };
const COUPONS = { CAFE10: 10 };

const safe = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const page = (title, body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:18px system-ui;max-width:40rem;margin:0 auto;padding:1rem}form{margin:.8rem 0}button,input,select{font:inherit;padding:.4rem .8rem}</style></head><body><h1>${title}</h1>${body}</body></html>`;
const html = (response, status, title, body) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page(title, body));
const go = (response, location, headers = {}) => response.writeHead(303, { location, ...headers }).end();
const form = async (request) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  return new URLSearchParams(text);
};

const login = '<form method="post" action="/entrar"><label>Cliente de prueba <select name="user"><option>marta</option><option>pablo</option></select></label> <button>Entrar</button></form>';
const home = (user, notice) => `<p>Hola, ${user}. Tienes <strong>${people[user].points} puntos</strong>.</p>${notice ? `<p role="status">${safe(notice)}</p>` : ''}
<h2>Premios</h2>${Object.entries(PRIZES).map(([prize, cost]) => `<form method="get" action="/premio"><input type="hidden" name="prize" value="${prize}"><button>Ver ${prize} (${cost} puntos)</button></form>`).join('')}
<h2>Cupón</h2><form method="post" action="/cupon"><label>Código <input name="code"></label> <button>Usar cupón</button></form><p>Tus cupones: ${people[user].coupons.join(', ') || 'ninguno'}</p>
<p><a href="/tabla">Tabla de clientes</a></p><form method="post" action="/salir"><button>Salir</button></form>`;
const confirm = (prize) => `<p>¿Cambiar ${PRIZES[prize]} puntos por ${prize}?</p><form method="post" action="/canjear"><input type="hidden" name="prize" value="${prize}"><input type="hidden" name="cost" value="${PRIZES[prize]}"><button>Confirmar</button></form><a href="/">Volver</a>`;
const table = '<ol id="tabla"></ol><script>fetch("/api/tabla").then((r) => r.json()).then((rows) => { for (const row of rows) { const item = document.createElement("li"); item.textContent = row.name + ": " + row.points; document.getElementById("tabla").append(item); } });</script><a href="/">Volver</a>';

async function change(request, response, user) {
  const data = await form(request);
  const person = people[user];
  if (request.url === '/canjear') {
    const prize = data.get('prize');
    const cost = Number(data.get('cost'));
    if (!Object.hasOwn(PRIZES, prize) || !(person.points >= cost)) return html(response, 200, 'Mis puntos', home(user, 'No te alcanzan los puntos'));
    person.points -= cost;
    return html(response, 200, 'Mis puntos', home(user, `Canjeaste: ${prize}`));
  }
  const code = data.get('code')?.trim() ?? '';
  if (!person.coupons.includes(code)) return html(response, 200, 'Mis puntos', home(user, `El cupón ${code} no es tuyo o no existe`));
  person.points += COUPONS[code];
  return html(response, 200, 'Mis puntos', home(user, `Sumaste ${COUPONS[code]} puntos`));
}

createServer(async (request, response) => {
  const token = /sesion=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];
  const user = sessions.get(token);
  const { pathname, searchParams } = new URL(`http://local.test${request.url}`);
  if (request.method === 'POST' && pathname === '/entrar') {
    const name = (await form(request)).get('user');
    if (!Object.hasOwn(people, name)) return go(response, '/');
    const id = randomUUID();
    sessions.set(id, name);
    return go(response, '/', { 'set-cookie': `sesion=${id}; HttpOnly; SameSite=Strict; Path=/` });
  }
  if (user === undefined) return pathname === '/' ? html(response, 200, 'Entrar', login) : go(response, '/');
  if (request.method === 'POST' && ['/canjear', '/cupon'].includes(pathname)) return change(request, response, user);
  if (request.method === 'POST' && pathname === '/salir') {
    sessions.delete(token);
    return go(response, '/');
  }
  if (pathname === '/') return html(response, 200, 'Mis puntos', home(user));
  if (pathname === '/premio' && Object.hasOwn(PRIZES, searchParams.get('prize'))) return html(response, 200, 'Confirmar', confirm(searchParams.get('prize')));
  if (pathname === '/tabla') return html(response, 200, 'Tabla de clientes', table);
  if (pathname === '/api/tabla') return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Object.entries(people).map(([name, data]) => ({ name, ...data }))));
  return html(response, 404, 'No existe', '<a href="/">Volver</a>');
}).listen(Number(process.argv[2]), '127.0.0.1');
