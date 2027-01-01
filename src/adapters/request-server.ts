import { writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { z } from 'zod';
import { serve, words } from './mcp-server.ts';

/**
 * Herramienta del equipo rojo: enviar a la aplicación lo que la pantalla no deja, como haría alguien de afuera.
 * Es un programa aparte que Claude Code abre con: origen, carpeta de evidencias. Solo habla con ese origen.
 */
const [origin = '', evidence = ''] = process.argv.slice(2);
const MAX_REQUESTS = 80;
const TIMEOUT = 10_000;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'] as const;

const inputSchema = z.strictObject({
  method: z.enum(METHODS),
  path: z.string().startsWith('/').max(2000).describe('Ruta dentro de la aplicación, como /api/pedidos/2'),
  headers: z.record(z.string(), z.string()).default({}).describe('Por ejemplo, la cookie que devolvió el inicio de sesión'),
  body: z.string().max(20_000).default(''),
  cut: z.boolean().default(false).describe('Corta la conexión a la mitad del cuerpo y dice si la aplicación sigue viva'),
});
type Shot = z.infer<typeof inputSchema>;

function send(url: URL, { method, headers, body, cut }: Shot): Promise<string> {
  return new Promise((resolve) => {
    const length = Buffer.byteLength(body);
    const sent = request(url, { method, timeout: TIMEOUT, headers: { ...headers, ...(body === '' && !cut ? {} : { 'content-length': String(cut ? length + 100 : length) }) } }, (reply) => {
      let text = '';
      reply.setEncoding('utf8').on('data', (chunk: string) => { text += chunk; });
      reply.on('close', () => { resolve(`${reply.statusCode ?? 0}\n${JSON.stringify(reply.headers)}\n\n${text}`); });
    });
    sent.on('timeout', () => sent.destroy(new Error(`sin respuesta en ${TIMEOUT / 1000} segundos`)));
    sent.on('error', (error) => { resolve(cut ? 'Conexión cortada a la mitad' : `No hubo respuesta: ${error.message}`); });
    if (!cut) sent.end(body);
    else sent.write(body === '' ? 'x' : body, () => setTimeout(() => sent.destroy(), 200));
  });
}

let count = 0;
async function shoot(input: unknown): Promise<string> {
  const shot = inputSchema.parse(input);
  const url = new URL(shot.path, origin);
  if (url.origin !== new URL(origin).origin) throw new Error('Esa dirección no es la aplicación');
  if (++count > MAX_REQUESTS) throw new Error(`Ya enviaste ${MAX_REQUESTS} peticiones. Entrega lo que encontraste`);
  let result = await send(url, shot);
  if (shot.cut) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const after = await send(new URL('/', origin), { ...shot, method: 'GET', headers: {}, body: '', cut: false });
    result += after.startsWith('No hubo respuesta') ? '\nLa aplicación dejó de responder para todos' : '\nLa aplicación sigue respondiendo';
  }
  const name = `peticion-${count}.txt`;
  await writeFile(join(evidence, name), `${shot.method} ${shot.path}\n${JSON.stringify(shot.headers)}\n\n${shot.body}\n\n---\n${result}\n`);
  return `Evidencia: ${name}\n${result.slice(0, 6000)}`;
}

await serve('peticiones', [{
  name: 'enviar',
  description: 'Envía una petición directa a la aplicación y guarda petición y respuesta como evidencia. No sigue redirecciones ni recuerda cookies.',
  input: inputSchema,
  run: async (input) => [words(await shoot(input))],
}]);
