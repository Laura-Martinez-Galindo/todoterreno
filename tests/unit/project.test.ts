import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git, gitWorkspace } from '../../src/adapters/git.ts';
import { inspectProject, saveProject } from '../../src/adapters/prepare.ts';
import { configSchema } from '../../src/core/config.ts';
import { identityProblem } from '../../src/core/identity.ts';
import { builderPaths, filesOutside } from '../../src/core/policy.ts';
import { charterText, prepareConfig } from '../../src/core/prepare.ts';
import { cleanEnv } from '../../src/adapters/process.ts';
import { charterFor, docsOf, nodeStack } from '../../src/core/project.ts';
import { tells } from '../../src/core/style.ts';
import { asking, design, newFactory, newRepo, research, write } from '../support.ts';

const CHARTER = '# Ficha\n\n## Negocio\nFloristería en Colombia\n\n## Tamaño\n200 pedidos al mes\n\n## Datos delicados\nDirecciones\n\n## Reglas\nNunca se cobra dos veces\n';

test('cada agente lee solo su parte de la ficha, y el que tiene internet no ve los datos delicados', () => {
  assert.equal(charterFor(CHARTER, 'research'), '## Negocio\nFloristería en Colombia\n\n## Tamaño\n200 pedidos al mes');
  assert.match(charterFor(CHARTER, 'spec') ?? '', /Colombia[^]*Direcciones[^]*dos veces/);
  assert.equal(charterFor(CHARTER, 'audit'), '## Datos delicados\nDirecciones');
  assert.equal(charterFor(CHARTER, 'build'), null);
  assert.equal(charterFor('Nunca vender datos', 'spec'), 'Nunca vender datos');
  assert.equal(charterFor(null, 'spec'), null);
});

test('las tecnologías llevan la versión instalada, y lo privado del proyecto no sale', () => {
  const stack = nodeStack({ dependencies: { next: '^16.0.0', '@casa/ui': 'workspace:*', sinLock: '^1.0.0' } }, { packages: { 'node_modules/next': { version: '16.2.1' } } });
  assert.deepEqual(stack, ['next 16.2.1', 'sinLock ^1.0.0']);
  assert.ok(docsOf(stack).includes('node_modules/next/dist/docs'));
});

test('el investigador y el arquitecto conocen el negocio y las versiones', async () => {
  const files = { 'ficha.md': CHARTER, 'package.json': '{"type":"module","dependencies":{"next":"16.2.1"}}' };
  for (const [kind, step] of [['technical', 'research'], ['architecture', 'design']] as const) {
    const factory = await newFactory({ spec: asking(kind), research: () => research('https://a.test/'), design: () => design('src/index.js') }, { charter: 'ficha.md' }, files);
    await factory.request();
    await factory.advance();
    assert.match(factory.calls.find((call) => call.step === step)?.text ?? '', /Floristería[^]*next 16\.2\.1/);
  }
});

test('el constructor recibe la documentación instalada, e instalar no cuenta como cambio suyo', async () => {
  const setup = `node -e "const f=require('fs');f.mkdirSync('node_modules/lib/dist/docs',{recursive:true});f.writeFileSync('node_modules/lib/dist/docs/a.md','x');f.writeFileSync('instalado.txt','x')"`;
  const factory = await newFactory({}, { setup }, { '.gitignore': 'node_modules\n', 'package.json': '{"type":"module","dependencies":{"lib":"1.0.0"}}' });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  assert.match(factory.calls.find(({ step }) => step === 'build')?.text ?? '', /## docs[^]*node_modules\/lib\/dist\/docs/);
  assert.equal((await factory.ticket()).run.status, 'ready');
});

test('un control no recibe las claves de este computador, salvo las que el proyecto pide', () => {
  const env = { Path: 'x', HOME: 'y', GITHUB_TOKEN: 'z', AWS_SECRET_ACCESS_KEY: 'z', PRUEBA_URL: 'u' };
  assert.deepEqual(cleanEnv(['PRUEBA_URL'], env), { Path: 'x', HOME: 'y', PRUEBA_URL: 'u' });
});

test('las señales de plantilla se reconocen sin molestar a una pantalla sobria', () => {
  assert.deepEqual(tells('<h2>Pedidos</h2><style>p{text-transform:uppercase}</style>'), []);
  assert.equal(tells('<h2>🚀 Pedidos</h2><style>h1{background-clip:text}b{background:linear-gradient(90deg,#667eea,#764ba2)}</style>').length, 3);
});

const told = { business: 'Floristería en Colombia', size: '', delicate: 'Direcciones', rules: '', pulls: true, url: 'https://flor.test' };

test('preparar un proyecto usa los controles que ya tiene y dice lo que falta', () => {
  const manifest = { scripts: { dev: 'next dev', lint: 'eslint .', test: 'vitest run' }, dependencies: { next: '16' }, devDependencies: { vitest: '4', typescript: '5' } };
  const { config: raw, gaps } = prepareConfig({ manifest, files: ['pnpm-lock.yaml', 'eslint.config.mjs'], githubBranch: 'main', docker: false, playwright: null, previous: null, unisolated: false }, told);
  const made = configSchema.parse(raw);
  assert.deepEqual(made.gates.map(({ run }) => run), ['pnpm run lint', 'pnpm run test']);
  assert.deepEqual([made.setup, made.app?.url, made.style, made.release?.production?.url], ['pnpm install --frozen-lockfile', 'http://localhost:3000/', 'DESIGN.md', 'https://flor.test']);
  assert.ok(made.contracts.includes('eslint.config.mjs'));
  assert.match(gaps.join('\n'), /«tipos»[^]*rollback/);
  assert.deepEqual(filesOutside(['src/app/page.tsx'], builderPaths(made, 'backend')), ['src/app/page.tsx']);
  assert.deepEqual(filesOutside(['src/app/page.tsx'], builderPaths(made, 'frontend')), []);
  assert.deepEqual(filesOutside(['src/app/api/route.ts', '.env.local'], builderPaths(made, 'backend')), ['.env.local']);
  assert.equal(charterText(told), '## Negocio\nFloristería en Colombia\n\n## Datos delicados\nDirecciones\n');
});

test('un proyecto sin ningún control no se puede preparar', () => {
  assert.throws(() => prepareConfig({ manifest: { scripts: { test: 'echo "Error: no test specified" && exit 1' }, dependencies: {}, devDependencies: {} }, files: [], githubBranch: null, docker: false, playwright: null, previous: null, unisolated: false }, told), /ningún control/);
});

test('preparar deja una configuración que la fábrica entiende y nunca pisa la que existe', async () => {
  const repo = await newRepo({ 'package.json': '{"scripts":{"test":"node --test"}}' });
  await rm(join(repo, 'factory.config.json'), { force: true });
  await saveProject(repo, await inspectProject(repo), told);
  assert.match(await readFile(join(repo, 'ficha.md'), 'utf8'), /Colombia/);
  await assert.rejects(inspectProject(repo), /ya tiene factory\.config\.json/);
});

test('con Playwright, preparar separa las pruebas de la aplicación completa', () => {
  const manifest = { scripts: { dev: 'vite', test: 'vitest run' }, dependencies: { vite: '8' }, devDependencies: { vitest: '4', '@playwright/test': '1' } };
  const { config: raw } = prepareConfig({ manifest, files: ['package-lock.json'], githubBranch: null, docker: false, playwright: null, previous: null, unisolated: false }, told);
  const { acceptance } = configSchema.parse(raw);
  assert.deepEqual(acceptance.e2e, ['tests/acceptance/e2e/**']);
  assert.match(acceptance.run, /--exclude "tests\/acceptance\/e2e\/\*\*".*&& npx playwright test tests\/acceptance\/e2e/);
});

test('los commits salen a nombre de quien trabaja en el proyecto, nunca de Claude ni de un nombre inventado', async () => {
  const repo = await newRepo();
  const workspace = await gitWorkspace(repo);
  const cwd = await workspace.open('HEAD');
  try {
    await write(cwd, { 'a.js': '1;\n' });
    await workspace.changed(cwd);
    const commit = await workspace.commit(cwd, 'cambio');
    assert.equal((await git(repo, 'log', '-1', '--format=%an <%ae> %cn <%ce> %b', commit)).trim(), 'Test <test@example.test> Test <test@example.test>');
    for (const [name, email] of [['Claude', 'ana@example.test'], ['Ana', 'noreply@anthropic.com']] as const) {
      await git(repo, 'config', 'user.name', name);
      await git(repo, 'config', 'user.email', email);
      await assert.rejects(workspace.commit(cwd, 'otro'), /no al tuyo/);
    }
  } finally {
    await workspace.close();
  }
  assert.match(identityProblem('', '') ?? '', /no sabe quién eres/);
  assert.equal(identityProblem('Claudia Pérez', 'claudia@example.test'), null);
});
