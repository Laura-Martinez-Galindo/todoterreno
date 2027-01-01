import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { openApp } from '../../src/adapters/app.ts';
import { freePort } from '../../src/adapters/launch.ts';
import { appSchema } from '../../src/core/apps.ts';
import { both, dice, without } from '../../src/core/wander.ts';
import { approved, delivery, newFactory, newRepo, RIGHT, untilBuilt, write } from '../support.ts';

const page = (script: string): string => `import { createServer } from 'node:http';
createServer((q, r) => { if (q.url === '/mal') { r.writeHead(500).end(); return; } r.setHeader('content-type', 'text/html'); r.end(${JSON.stringify(`<button onclick="${script}">Guardar</button><input name="nombre"><a href="https://ejemplo.test/">Afuera</a>`)}); }).listen(Number(process.argv[2]), '127.0.0.1');
`;
const appOn = (port: number) => appSchema.parse({ start: `node src/server.js ${port}`, url: `http://127.0.0.1:${port}/`, waitSeconds: 10 });

test('con la misma semilla da los mismos pasos, y compara fallos sin mirar sus números', () => {
  const [one, other] = [dice(7), dice(7)];
  assert.deepEqual([one(), one()], [other(), other()]);
  const found = [{ what: 'El servidor respondió 500 a GET /citas/12', steps: [] }];
  const again = [{ what: 'El servidor respondió 500 a GET /citas/94', steps: [] }];
  assert.deepEqual([without(found, again), both(found, again)], [[], found]);
});

test('los clics al azar encuentran lo que se cae y no se quejan de una página sana', { timeout: 90_000 }, async () => {
  const look = async (script: string): Promise<string> => {
    const repo = await newRepo({ 'src/server.js': page(script) });
    const app = await openApp(appOn(await freePort()), repo, join(repo, 'evidencia'));
    assert.ok('url' in app);
    const found = await app.wander(1).finally(() => app.close());
    return found.map(({ what, steps }) => `${what} ${steps.join()}`).join('\n');
  };
  const [broken, healthy] = await Promise.all([look("fetch('/mal');null.x"), look('1')]);
  assert.match(broken, /La página falló con[^]*clic en «Guardar»/);
  assert.match(broken, /respondió 500 a GET \/mal/);
  assert.equal(healthy, '');
});

test('solo vuelve al constructor lo que no pasaba antes, y una sola vez', { timeout: 110_000 }, async () => {
  const port = await freePort();
  const factory = await newFactory({
    verify: () => ({ ...approved, criteria: approved.criteria.map((item) => ({ ...item, method: 'code' as const })) }),
    build: async (_, cwd) => { await write(cwd, { 'src/sum.js': RIGHT, 'src/server.js': page('null.x') }); return delivery; },
  }, { app: appOn(port) }, { 'src/server.js': page('1') });
  // QA exige capturas cuando hay aplicación. Aquí solo interesa lo que hace el programa.
  const open = factory.deps.openApp;
  let opened = 0;
  Object.assign(factory.deps, { openApp: async (cwd: string) => (opened++ % 5 === 0 ? null : open(cwd)) });
  await untilBuilt(factory).catch(() => undefined);
  const { run } = await factory.ticket();
  assert.deepEqual(run.failures.map(({ source }) => source), ['clics al azar']);
  assert.match(run.failures[0]?.detail ?? '', /Guardar/);
});
