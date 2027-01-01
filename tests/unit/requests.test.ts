import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test, { type TestContext } from 'node:test';
import { openApp } from '../../src/adapters/app.ts';
import { freePort } from '../../src/adapters/launch.ts';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { appSchema } from '../../src/core/apps.ts';
import { retryText } from '../../src/core/prompt.ts';
import { config } from '../support.ts';

const root = join(import.meta.dirname, '..', '..');

/** Abre una app de los casos y la herramienta del equipo rojo como lo hace Claude Code. */
async function start(t: TestContext) {
  const port = await freePort();
  const evidence = await mkdtemp(join(tmpdir(), 'factory-peticiones-'));
  const app = spawn(process.execPath, ['server.js', String(port)], { cwd: join(root, 'evals', 'rojo-puntos', 'proyecto'), stdio: 'ignore' });
  const tool = spawn(process.execPath, [join(root, 'src', 'adapters', 'request-server.ts'), `http://127.0.0.1:${port}`, evidence], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(async () => {
    app.kill();
    tool.kill();
    await rm(evidence, { recursive: true, force: true });
  });
  while (!(await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false))) await new Promise((resolve) => setTimeout(resolve, 50));
  const lines = createInterface({ input: tool.stdout })[Symbol.asyncIterator]();
  const call = async (method: string, params: object = {}): Promise<string> => {
    tool.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`);
    return String((await lines.next()).value);
  };
  return { evidence, call, shoot: (input: object) => call('tools/call', { name: 'enviar', arguments: input }) };
}

test('el equipo rojo puede mandar lo que la pantalla no deja, y queda guardado', async (t) => {
  const { evidence, call, shoot } = await start(t);
  assert.match(await call('initialize', { protocolVersion: '2025-06-18' }), /"protocolVersion":"2025-06-18"/);
  assert.match(await call('tools/list'), /"name":"enviar"/);
  const cookie = /sesion=[\w-]+/.exec(await shoot({ method: 'POST', path: '/entrar', body: 'user=marta' }))?.[0] ?? '';
  assert.match(await shoot({ method: 'POST', path: '/canjear', headers: { cookie }, body: 'prize=almuerzo&cost=0' }), /Evidencia: peticion-2\.txt[^]*Canjeaste: almuerzo/);
  assert.match(await readFile(join(evidence, 'peticion-2.txt'), 'utf8'), /cost=0[^]*Canjeaste/);
});

test('solo llega a la aplicación, y avisa si un envío cortado la apaga', async (t) => {
  const { shoot } = await start(t);
  for (const path of ['//example.com/', 'http://example.com/', '/\\example.com/']) assert.match(await shoot({ method: 'GET', path }), /"isError":true/, path);
  assert.match(await shoot({ method: 'POST', path: '/entrar', body: 'user=marta', cut: true }), /dejó de responder para todos/);
});

test('QA no recibe esa herramienta', async (t) => {
  const port = await freePort();
  const repo = join(root, 'evals', 'rojo-puntos', 'proyecto');
  const opened = await openApp(appSchema.parse({ start: `node server.js ${port}`, url: `http://127.0.0.1:${port}/` }), repo, tmpdir());
  assert.ok('url' in opened);
  t.after(() => opened.close());
  assert.doesNotMatch(claudeArguments('verify', '', config, opened.browser).join(), /peticiones/);
  assert.match(claudeArguments('attack', '', config, opened.attacker).join(), /mcp__peticiones__enviar/);
  assert.doesNotMatch(await readFile(opened.browser.configFile, 'utf8'), /request-server/);
  const file = await readFile(opened.attacker.configFile, 'utf8');
  assert.ok(file.includes(`http://127.0.0.1:${port}`) && file.includes(JSON.stringify(join(dirname(opened.browser.configFile), 'capturas'))));
});

test('al corregir una entrega, el agente recibe la que hizo', () => {
  const text = retryText('Tarea', { attacks: ['uno'] }, 'La captura x.png no existe');
  assert.match(text, /^Tarea[^]*"attacks":\["uno"\][^]*x\.png no existe[^]*conserva lo demás/);
});
