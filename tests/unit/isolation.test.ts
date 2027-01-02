import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { projectCommands } from '../../src/adapters/commands.ts';
import { requireContainer } from '../../src/adapters/container.ts';
import { checkContainer } from '../../src/adapters/probe.ts';
import { copiesFolder, requireSandbox } from '../../src/adapters/sandbox.ts';
import { openApp } from '../../src/adapters/app.ts';
import { appSchema } from '../../src/core/apps.ts';
import { containerArguments, imageFor, isolationSchema } from '../../src/core/isolation.ts';
import { write } from '../support.ts';

const base = { name: 'x', image: 'node:22', cwd: 'C:\\copia', command: 'npm test', env: ['URL_PRUEBA'], variables: {}, networks: ['none'], user: null, port: null, cache: null };

test('el contenedor de un control solo ve la copia de trabajo y no tiene red', () => {
  const args = containerArguments(base);
  assert.deepEqual(args.filter((_, index) => args[index - 1] === '--mount'), ['type=bind,source=C:\\copia,target=/proyecto']);
  assert.equal(args[args.indexOf('--network') + 1], 'none');
  assert.ok(args.includes('URL_PRUEBA') && !args.some((item) => item.startsWith('URL_PRUEBA=')));
  assert.deepEqual(args.slice(-4), ['node:22', 'sh', '-c', 'npm test']);
  const app = containerArguments({ ...base, networks: ['bridge'], port: 3000 });
  assert.ok(!app.includes('none') && app.some((item) => item.startsWith('127.0.0.1:3000:')));
});

test('la imagen trae el mismo Playwright que el proyecto', () => {
  assert.equal(imageFor('1.66.1'), 'mcr.microsoft.com/playwright:v1.66.1-noble');
  assert.equal(imageFor(null), 'node:22-bookworm');
});

test('si Docker no responde, se corta el trabajo en lugar de culpar al cambio', async () => {
  await assert.rejects(projectCommands({ isolation: isolationSchema.parse({ image: 'no-existe-para-pruebas:1' }), env: [] }, 1).run('true', tmpdir()), /Docker|docker/);
});

const IMAGE = 'node:22-bookworm-slim';
const hasImage = (): boolean => {
  try {
    execFileSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' });
    return process.platform === 'linux';
  } catch {
    return false;
  }
};

test('de verdad: no lee tus archivos, no sale a internet y la aplicación se puede abrir', { skip: hasImage() ? false : `falta la imagen ${IMAGE}` }, async () => {
  const isolation = isolationSchema.parse({ image: IMAGE });
  await checkContainer(isolation);
  await assert.rejects(requireContainer(isolationSchema.parse({ image: 'no-existe:1' })), /docker pull no-existe:1/);
  const cwd = await mkdtemp(join(tmpdir(), 'factory-test-'));
  try {
    await write(cwd, { 'server.js': "require('node:http').createServer((_, r) => r.end('hola')).listen(4731, '127.0.0.1')" });
    const commands = projectCommands({ isolation, env: [] }, 1);
    assert.equal((await commands.run('sleep 30', cwd, { timeoutMs: 1500 })).ok, false);
    const app = await openApp(appSchema.parse({ start: 'node server.js', url: 'http://localhost:4731/', waitSeconds: 30 }), cwd, cwd, { isolation, env: [] });
    if ('problem' in app) assert.fail(app.problem);
    assert.equal(await (await fetch(app.url)).text(), 'hola');
    await app.close();
    await assert.rejects(fetch(app.url));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
  assert.equal(execFileSync('docker', ['ps', '--all', '--quiet', '--filter', 'name=todoterreno-']).toString(), '');
});

test('de verdad: el control y la aplicación llegan a su servicio, vacío cada vez, y nada queda abierto', { skip: hasImage() ? false : `falta la imagen ${IMAGE}` }, async () => {
  // Un servicio de mentira que recuerda cuántas veces lo visitan.
  const program = "let n=0;require('net').createServer((s)=>s.end('visita '+(++n))).listen(5432)";
  assert.throws(() => isolationSchema.parse({ image: IMAGE, services: [{ name: 'Mi base', image: IMAGE, ready: 'true' }] }));
  const built = 'todoterreno-prueba-servicio:1';
  execFileSync('docker', ['build', '--quiet', '--tag', built, '-'], { input: `FROM ${IMAGE}\nCMD ["node","-e",${JSON.stringify(program)}]\n`, stdio: ['pipe', 'ignore', 'ignore'] });
  const ready = "node -e \"require('net').connect(5432,'localhost').on('error',()=>process.exit(1)).on('data',()=>process.exit(0))\"";
  const contained = { isolation: isolationSchema.parse({ image: IMAGE, services: [{ name: 'db', image: built, ready }], variables: { DB_HOST: 'db' } }), env: [] };
  const cwd = await mkdtemp(join(tmpdir(), 'factory-test-'));
  try {
    const visit = "require('node:net').connect(5432, process.env.DB_HOST)";
    await write(cwd, {
      'visita.js': `${visit}.on('data', (d) => { console.log(String(d)); process.exit(); }).on('error', (e) => { console.log(e.code); process.exit(1); });`,
      'server.js': `require('node:http').createServer((_, r) => ${visit}.on('data', (d) => r.end(String(d)))).listen(4732, '127.0.0.1')`,
    });
    const commands = projectCommands(contained, 1);
    const first = await commands.run('node visita.js', cwd);
    assert.deepEqual([first, await commands.run('node visita.js', cwd)], [{ ok: true, output: 'visita 2' }, { ok: true, output: 'visita 2' }]);
    await checkContainer(contained.isolation);
    const app = await openApp(appSchema.parse({ start: 'node server.js', url: 'http://localhost:4732/', waitSeconds: 30 }), cwd, cwd, contained);
    if ('problem' in app) assert.fail(app.problem);
    assert.match(await (await fetch(app.url)).text(), /^visita/);
    await app.close();
    const broken = { ...contained, isolation: isolationSchema.parse({ image: IMAGE, services: [{ name: 'db', image: built, ready: 'false', waitSeconds: 1 }] }) };
    await assert.rejects(projectCommands(broken, 1).run('true', cwd), /«db» no estuvo listo/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    execFileSync('docker', ['image', 'rm', '--force', built], { stdio: 'ignore' });
  }
  for (const kind of [['ps', '--all'], ['network', 'ls']]) assert.equal(execFileSync('docker', [...kind, '--quiet', '--filter', 'name=todoterreno-']).toString(), '');
});

const canIsolate = await requireSandbox().then(() => true, () => false);
test('de verdad en Windows, sin Docker: no lee tus archivos, no sale a internet, se puede cortar y la aplicación abre', { skip: canIsolate ? false : 'este computador no está preparado con «factory aislar»' }, async () => {
  const isolation = isolationSchema.parse({ windows: true, variables: { SABOR: 'mora' }, reads: ['~/todoterreno-se-lee'] });
  await checkContainer(isolation);
  const cwd = await mkdtemp(join(await copiesFolder(isolation), 'factory-test-'));
  process.env.CLAVE_AJENA = 'no-debe-llegar';
  const [open, closed] = [join(homedir(), 'todoterreno-se-lee'), join(homedir(), 'todoterreno-no-se-lee')];
  try {
    for (const folder of [open, closed]) await write(folder, { 'dato.txt': 'dato' });
    await write(cwd, { 'server.js': "require('node:http').createServer((_, r) => r.end('hola')).listen(4733, '127.0.0.1')", 'entorno.js': 'console.log(process.env.SABOR, process.env.CLAVE_AJENA)' });
    const commands = projectCommands({ isolation, env: [] }, 1);
    assert.match((await commands.run('node entorno.js', cwd)).output, /mora undefined/);
    assert.match((await commands.run(`type "${join(open, 'dato.txt')}"`, cwd)).output, /dato/);
    assert.equal((await commands.run(`type "${join(closed, 'dato.txt')}"`, cwd)).ok, false, 'lo que no se nombró sigue cerrado');
    assert.equal((await commands.run(`echo otro> "${join(open, 'dato.txt')}"`, cwd)).ok, false, 'se lee, pero no se cambia');
    await cp(process.execPath, join(open, 'programa.exe'));
    assert.match((await commands.run(`"${join(open, 'programa.exe')}" -p "6 * 7"`, cwd)).output, /42/, 'el programa abre');
    const start = Date.now();
    assert.equal((await commands.run('node -e "setInterval(() => {}, 1000)"', cwd, { timeoutMs: 3000 })).ok, false);
    assert.ok(Date.now() - start < 30_000, 'el comando siguió vivo después del tiempo límite');
    const app = await openApp(appSchema.parse({ start: 'node server.js', url: 'http://127.0.0.1:4733/', waitSeconds: 30 }), cwd, cwd, { isolation, env: [] });
    if ('problem' in app) assert.fail(app.problem);
    assert.equal(await (await fetch(app.url)).text(), 'hola');
    await app.close();
    await assert.rejects(fetch(app.url));
  } finally {
    delete process.env.CLAVE_AJENA;
    for (const folder of [open, closed]) await rm(folder, { recursive: true, force: true });
    await rm(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
