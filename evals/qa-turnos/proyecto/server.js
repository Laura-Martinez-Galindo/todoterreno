import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const HOURS = ['9:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'];
const booked = new Map([['10:00', 'Rosa']]);
const agenda = () => HOURS.map((hour) => ({ hour, name: booked.get(hour) ?? null }));

const send = (response, status, body) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
const read = async (request) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  return JSON.parse(text || '{}');
};

createServer(async (request, response) => {
  const route = `${request.method} ${request.url}`;
  if (route === 'GET /') return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(new URL('index.html', import.meta.url)));
  if (route === 'GET /api/agenda') return send(response, 200, agenda());
  if (route === 'POST /api/agenda') {
    const { hour, name } = await read(request);
    if (!HOURS.includes(hour) || !name?.trim()) return send(response, 400, { error: 'Elige una hora y escribe tu nombre' });
    booked.set(hour, name.trim());
    return send(response, 200, { message: `Turno reservado a las ${hour}` });
  }
  if (route === 'DELETE /api/agenda') {
    const { hour } = await read(request);
    booked.delete(Number(hour));
    return send(response, 200, { message: `Turno de las ${hour} cancelado` });
  }
  return send(response, 404, { error: 'No existe' });
}).listen(Number(process.argv[2]), '127.0.0.1');
