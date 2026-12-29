import assert from 'node:assert/strict';
import { access, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { freePort, openApp } from '../../src/adapters/app.ts';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { loadInstructions } from '../../src/adapters/claude.ts';
import { fileLab } from '../../src/adapters/lab.ts';
import { allowOnly } from '../../src/adapters/proxy.ts';
import type { Report } from '../../src/core/artifacts.ts';
import { appSchema } from '../../src/core/config.ts';
import { needsRedTeam } from '../../src/core/policy.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { reportProblem } from '../../src/workflow/review.ts';
import { approved, config, newFactory, newRepo, RIGHT, ticketDraft, untilBuilt } from '../support.ts';

const SERVER = "import { createServer } from 'node:http';\ncreateServer((_, r) => r.end('hola')).listen(Number(process.argv[2]), '127.0.0.1');\n";
const appOn = (port: number, start = `node server.js ${port}`) => appSchema.parse({ start, url: `http://127.0.0.1:${port}/`, waitSeconds: 5 });
const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

const ticket = { ...ticketDraft, id: 'T001', spec: 'S001', after: [] };
const report = (change: Partial<Report['criteria'][number]>): Report => ({ criteria: [{ criterion: 'C1', met: true, evidence: 'Lo vi', method: 'app', screenshots: ['a.png'], ...change }], findings: [], later: [] });

test('QA no puede decir que usó la aplicación sin una captura que exista', () => {
  assert.equal(reportProblem(report({}), { ticket }, ['a.png']), null);
  assert.equal(reportProblem(report({ screenshots: ['..\\capturas\\a.png'] }), { ticket }, ['a.png']), null);
  assert.match(reportProblem(report({}), { ticket }, ['b.png']) ?? '', /a\.png no existe/);
  const invented = { criterion: 'C1', problem: 'Se cae', reproduction: 'Abrir //', screenshots: ['c.png'] };
  assert.match(reportProblem({ ...report({}), findings: [invented] }, { ticket }, ['a.png']) ?? '', /c\.png no existe/);
  assert.match(reportProblem(report({ screenshots: [] }), { ticket }, []) ?? '', /no trae capturas/);
  assert.match(reportProblem(report({ method: 'code' }), { ticket }, []) ?? '', /no la usaste/);
  assert.match(reportProblem(report({}), { ticket }, null) ?? '', /debe ser `code`/);
  assert.match(reportProblem(report({ criterion: 'C9' }), { ticket }, ['a.png']) ?? '', /Falta el resultado de C1/);
});

test('el programa elige las skills de QA según lo que va a revisar', async () => {
  assert.deepEqual(skillsOf('verify', { app: null }), ['revision-con-evidencia']);
  assert.deepEqual(skillsOf('verify', { app: 'http://localhost:1', }), ['revision-con-evidencia', 'explorar-app']);
  const text = await loadInstructions(join(import.meta.dirname, '..', '..'), 'verify', new Map(), { app: 'http://localhost:1'});
  assert.match(text, /Usar la aplicación/);
  assert.ok(text.length < config.limits.instructionChars);
  assert.deepEqual([needsRedTeam('low', []), needsRedTeam('medium', []), needsRedTeam('high', []), needsRedTeam('low', ['a.ts:1'])], [false, false, true, true]);
});

test('el navegador solo recibe acciones de persona, nunca ejecutar código ni subir archivos', async (t) => {
  const repo = await newRepo({ 'server.js': SERVER });
  const opened = await openApp(appOn(await freePort()), repo, join(repo, 'evidencia'));
  assert.ok('url' in opened);
  t.after(() => opened.close());
  const args = claudeArguments('verify', '', config, opened.browser);
  const allowed = args[args.indexOf('--allowedTools') + 1] ?? '';
  assert.match(allowed, /browser_click/);
  assert.doesNotMatch(allowed, /evaluate|run_code|file_upload|browser_drop|install/);
  assert.ok(args.includes('--strict-mcp-config') && args.includes(opened.browser.configFile));
  assert.ok(!claudeArguments('verify', '', config).includes('--mcp-config'));
});

test('el programa mide si la primera pantalla cabe en un celular', async (t) => {
  const page = (style: string): string => `import { createServer } from 'node:http'; createServer((_, r) => r.setHeader('content-type', 'text/html; charset=utf-8').end('<meta name=viewport content="width=device-width"><p style="${style}">Pedido de Iván, abonó cero</p>')).listen(Number(process.argv[2]), '127.0.0.1')`;
  const measure = async (style: string): Promise<string | null> => {
    const opened = await openApp(appOn(await freePort()), await newRepo({ 'server.js': page(style) }), tmpdir());
    assert.ok('url' in opened);
    t.after(() => opened.close());
    return opened.tooWide();
  };
  assert.equal(await measure('margin:0'), null);
  assert.match(await measure('width:600px') ?? '', /mide 6\d\d de ancho/);
  assert.match(await measure('width:120px;overflow:hidden;white-space:nowrap') ?? '', /Pedido de Iván/);
  for (const fine of ['width:120px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis', 'width:120px;overflow-x:auto;white-space:nowrap', 'position:absolute;width:1px;height:1px;overflow:hidden']) assert.equal(await measure(fine), null, fine);
});

test('la aplicación se abre, guarda solo las capturas citadas y se cierra por completo', async () => {
  const repo = await newRepo({ 'server.js': SERVER, 'package.json': '{"type":"module"}' });
  const app = appOn(await freePort());
  const opened = await openApp(app, repo, join(repo, 'evidencia'));
  assert.ok('url' in opened);
  await assert.rejects(openApp(app, repo, repo), /Ya hay algo abierto/);
  const folder = join(dirname(opened.browser.configFile), 'capturas');
  for (const name of ['a.png', 'b.png', 'pagina.yml']) await writeFile(join(folder, name), name);
  assert.deepEqual((await opened.screenshots()).sort(), ['a.png', 'b.png']);
  await opened.keep('T001', ['a.png']);
  assert.deepEqual(await readdir(join(repo, 'evidencia', 'T001')), ['a.png']);
  await opened.close();
  await assert.rejects(fetch(app.url));
  assert.equal(await exists(folder), false);
});

test('si la aplicación no abre, el motivo vuelve al constructor y QA no revisa a ciegas', async () => {
  const port = await freePort();
  const factory = await newFactory({ replan: ({ reason }) => { throw new Error(reason); } }, { app: appOn(port, 'node -e "console.error(\'falta la tabla\'); process.exit(1)"'), limits: { ...config.limits, attempts: 1 } });
  await assert.rejects(untilBuilt(factory), /abrir la aplicación[\s\S]*falta la tabla/);
  assert.ok(!factory.calls.some(({ step }) => step === 'verify'));
});

test('QA recibe la dirección de la aplicación, y leer el código no basta', async () => {
  const port = await freePort();
  const factory = await newFactory({ verify: () => approved }, { app: appOn(port) }, { 'server.js': SERVER, 'src/sum.js': RIGHT.replace('+', '-') });
  await assert.rejects(untilBuilt(factory), /no la usaste/);
  assert.match(factory.calls.find(({ step }) => step === 'verify')?.text ?? '', new RegExp(`## app\nhttp://127\\.0\\.0\\.1:${port}/`));
  await assert.rejects(fetch(`http://127.0.0.1:${port}/`), 'la aplicación debe quedar cerrada aunque QA falle');
});

test('el filtro solo deja pasar los sitios de la lista', async (t) => {
  const servers = [createServer((_, r) => r.end('app')), createServer((_, r) => r.end('otro'))];
  for (const server of servers) await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const [app = 0, other = 0] = servers.map((server) => (server.address() as AddressInfo).port);
  const proxy = await allowOnly([`127.0.0.1:${app}`]);
  t.after(async () => { await proxy.close(); servers.forEach((server) => server.close()); });
  const { port } = new URL(proxy.url);
  const visit = (path: string): Promise<number | undefined> =>
    new Promise((resolve, reject) => { get({ port, host: '127.0.0.1', path, agent: false }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject); });
  const tunnel = (path: string): Promise<number | undefined> =>
    new Promise((resolve, reject) => { get({ port, host: '127.0.0.1', method: 'CONNECT', path, agent: false }).on('connect', (r, socket) => { socket.destroy(); resolve(r.statusCode); }).on('error', reject); });
  assert.deepEqual(await Promise.all([visit(`http://127.0.0.1:${app}/`), visit(`http://127.0.0.1:${other}/`), visit('http://example.com/')]), [200, 403, 403]);
  assert.deepEqual(await Promise.all([tunnel(`127.0.0.1:${app}`), tunnel(`127.0.0.1:${other}`), tunnel('example.com:443')]), [200, 403, 403]);
});

test('los casos de QA son válidos, uno es reservado y ninguno delata sus errores en el código', async () => {
  const root = join(import.meta.dirname, '..', '..');
  const cases = await fileLab(root, config, () => undefined).cases('verify');
  assert.deepEqual(cases.map(({ reserved }) => reserved).sort(), [false, true]);
  for (const { name, work } of cases) {
    assert.ok(work !== null);
    for (const file of work.ticket.files) assert.doesNotMatch(await readFile(join(root, 'evals', name, 'proyecto', file), 'utf8'), /bug|a prop[oó]sito|error puesto/i);
  }
});

test('una dirección que no es de este computador no es una aplicación válida', () => {
  for (const url of ['https://ejemplo.com:443/', 'http://localhost.ejemplo.com:80/', 'http://localhost/']) assert.equal(appSchema.safeParse({ start: 'x', url }).success, false);
});
