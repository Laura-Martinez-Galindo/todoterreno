import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { projectCommands } from '../../src/adapters/commands.ts';
import { checkContainer, requireContainer } from '../../src/adapters/container.ts';
import { openApp } from '../../src/adapters/app.ts';
import { appSchema } from '../../src/core/config.ts';
import { containerArguments, imageFor } from '../../src/core/isolation.ts';
import { write } from '../support.ts';

const base = { name: 'x', image: 'node:22', cwd: 'C:\\copia', command: 'npm test', env: ['URL_PRUEBA'], network: false, user: null, port: null, cache: null };

test('el contenedor de un control solo ve la copia de trabajo y no tiene red', () => {
  const args = containerArguments(base);
  assert.deepEqual(args.filter((_, index) => args[index - 1] === '--mount'), ['type=bind,source=C:\\copia,target=/proyecto']);
  assert.equal(args[args.indexOf('--network') + 1], 'none');
  assert.ok(args.includes('URL_PRUEBA') && !args.some((item) => item.startsWith('URL_PRUEBA=')));
  assert.deepEqual(args.slice(-4), ['node:22', 'sh', '-c', 'npm test']);
  const app = containerArguments({ ...base, network: true, port: 3000 });
  assert.ok(!app.includes('--network') && app.some((item) => item.startsWith('127.0.0.1:3000:')));
});

test('la imagen trae el mismo Playwright que el proyecto', () => {
  assert.equal(imageFor('1.66.1'), 'mcr.microsoft.com/playwright:v1.66.1-noble');
  assert.equal(imageFor(null), 'node:22-bookworm');
});

test('si Docker no responde, se corta el trabajo en lugar de culpar al cambio', async () => {
  await assert.rejects(projectCommands({ isolation: { image: 'no-existe-para-pruebas:1' }, env: [] }, 1).run('true', tmpdir()), /Docker|docker/);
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
  const isolation = { image: IMAGE };
  await checkContainer(isolation);
  await assert.rejects(requireContainer({ image: 'no-existe:1' }), /docker pull no-existe:1/);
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
