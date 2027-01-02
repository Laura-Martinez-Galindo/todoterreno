import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { gitHub } from '../../src/adapters/github.ts';
import { publisher } from '../../src/adapters/publisher.ts';
import { configSchema } from '../../src/core/config.ts';
import { findMissing } from '../../src/core/detector.ts';
import { filesOutside } from '../../src/core/policy.ts';
import { decisionText } from '../../src/core/present.ts';
import { withoutFolders } from '../../src/core/private.ts';
import { checksState, PIPELINE_PATHS, workflowProblem } from '../../src/core/release.ts';
import { config, newFactory, type Script, ticketDraft, untilBuilt, write } from '../support.ts';
import type { Dependencies, Remote } from '../../src/workflow/ports.ts';

const SHA = 'a'.repeat(40);
const release = configSchema.shape.release.parse({ production: { run: 'publicar {commit}', url: 'https://flor.test/', version: 'https://flor.test/version', rollback: 'volver {commit}' } });
const COMMANDS = [config.gates[0]?.run ?? '', config.lessons.run, config.acceptance.run];
const workflow = (change: { uses?: string; on?: string; top?: string; run?: string; timeout?: string } = {}) => `name: fabrica
on: ${change.on ?? '[pull_request]'}
${change.top ?? 'permissions:\n  contents: read'}
jobs:
  controles:
    runs-on: ubuntu-latest
    ${change.timeout ?? 'timeout-minutes: 15'}
    steps:
      - uses: ${change.uses ?? 'actions/checkout@v6'}
${[...COMMANDS, change.run ?? 'echo listo'].map((run) => `      - run: |\n          ${run}`).join('\n')}
`;

/** GitHub de mentira: anota lo que le piden y responde lo que diga la prueba. */
const fakeRemote = (checks: () => Awaited<ReturnType<Remote['checks']>> = () => ({ state: 'pass', detail: '' })) => {
  const asked: string[] = [];
  const remote: Remote = {
    requireCurrent: () => Promise.resolve(),
    push: (commit) => Promise.resolve(void asked.push(`push ${commit}`)),
    openPull: (id, _, title, body) => {
      asked.push(`pull ${title}\n${body}`);
      return Promise.resolve(`https://github.test/${id}`);
    },
    checks: () => Promise.resolve(checks()),
    pin: (actions) => Promise.resolve(new Map(actions.map((action) => [action, action.replace(/@.*/, `@${SHA}`)]))),
  };
  return { asked, remote };
};

const draft = { summary: 'Corre los controles en cada cambio', secrets: [{ name: 'TOKEN_SITIO', where: 'Ajustes del repositorio', why: 'Publicar' }], person: ['Crear la clave'], rollback: 'Se publica el commit anterior', files: ['.github/workflows/fabrica.yml'] };
const pipeline = (...sources: readonly string[]): NonNullable<Script['pipeline']> => async (_, cwd, call) => {
  await write(cwd, { '.github/workflows/fabrica.yml': sources[call] ?? workflow() });
  return draft;
};
const releasing = async (script: Script, given: Partial<Dependencies>) => {
  const factory = await newFactory(script, { release });
  Object.assign(factory.deps, given);
  return factory;
};
const kinds = async (factory: Awaited<ReturnType<typeof releasing>>) => findMissing(await factory.deps.store.state(factory.deps.config)).person.map(({ action }) => action.kind);

test('la persona aprueba los controles de GitHub, el cambio llega en un pull request y después lo publica', async () => {
  const { asked, remote } = fakeRemote();
  const published: string[] = [];
  const factory = await releasing({ pipeline: pipeline() }, { remote, publisher: { publish: (commit) => Promise.resolve((published.push(commit), null)), rollback: () => Promise.resolve(null) } });
  await untilBuilt(factory);
  const before = await factory.deps.store.state(factory.deps.config);
  assert.match(decisionText(before, { kind: 'review-pipeline', id: 'PUBLICACION' }, []), /Crear la clave[^]*TOKEN_SITIO/);
  assert.match(asked.join('\n'), /pull T001: [^]*C1/);
  assert.equal((await factory.ticket()).run.pull, 'https://github.test/T001');
  await factory.answer('review-pipeline');
  assert.match(await git(factory.repo, 'show', 'HEAD:.github/workflows/fabrica.yml'), new RegExp(`checkout@${SHA} # v6`));
  assert.deepEqual((await factory.deps.store.state(factory.deps.config)).pipeline, { missing: [], draft: null });
  await factory.answer('review-ticket');
  assert.deepEqual(await kinds(factory), ['publish']);
  await factory.answer('publish');
  assert.deepEqual(published, [await factory.deps.repository.head()]);
  assert.deepEqual(await kinds(factory), []);
  assert.equal((await factory.deps.store.state(factory.deps.config)).releases[0]?.status, 'live');
});

test('corregir la publicación parte de la propuesta anterior', async () => {
  const seen: string[] = [];
  const factory = await releasing({ pipeline: async (_, cwd) => {
    const file = join(cwd, '.github', 'workflows', 'fabrica.yml');
    seen.push(await readFile(file, 'utf8').catch(() => ''));
    await write(cwd, { '.github/workflows/fabrica.yml': `${seen.at(-1) === '' ? workflow() : seen.at(-1) ?? ''}\n# otra vuelta\n` });
    return draft;
  } }, { remote: fakeRemote().remote });
  await untilBuilt(factory);
  for (const correction of ['Avisa por correo', 'Solo en main']) {
    await factory.answer('review-pipeline', { accept: false, correction });
    await factory.advance();
  }
  assert.match(seen[2] ?? '', /otra vuelta[^]*otra vuelta/);
  assert.match(factory.calls.filter(({ step }) => step === 'pipeline')[2]?.text ?? '', /Solo en main[^]*- Avisa por correo/);
});

test('GitHub decide si un cambio se une: espera si no terminó y lo devuelve si falló', async () => {
  let state: 'pending' | 'fail' = 'pending';
  const { remote } = fakeRemote(() => ({ state, detail: 'tipos: falta un archivo' }));
  const factory = await releasing({ pipeline: pipeline() }, { remote });
  await untilBuilt(factory);
  await factory.answer('review-pipeline');
  await assert.rejects(factory.answer('review-ticket'), /todavía está comprobando/);
  state = 'fail';
  await factory.answer('review-ticket');
  const { run } = await factory.ticket();
  assert.equal(run.status, 'stopped');
  assert.match(run.reason, /en GitHub falló:\ntipos/);
});

test('si la versión nueva no abre, la persona decide volver a la anterior', async () => {
  const { remote } = fakeRemote();
  const back: string[] = [];
  let works = true;
  const factory = await releasing({ pipeline: pipeline(), tickets: (_, __, call) => ({ tickets: [{ ...ticketDraft, title: `Sumar ${call}` }] }), build: async (_, cwd, call) => {
    await write(cwd, { 'src/sum.js': `export const sum = (a, b) => a + b;\n// ${call}\n` });
    return { summary: 'Hecho', doubts: [], contractChange: null, blocked: null };
  }, tests: async ({ ticket: { id } }, cwd) => {
    await write(cwd, { [`tests/acceptance/${id}.test.js`]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { readFileSync } from 'node:fs';\ntest('${id}-C1: suma', () => assert.match(readFileSync('src/sum.js', 'utf8'), /${id === 'T001' ? 'a \\+ b' : '[1-9]'}/));\n` });
    return { summary: 'Pruebas', already: [], offScreen: [] };
  } }, { remote, publisher: { publish: () => Promise.resolve(works ? null : 'no abre'), rollback: (commit) => Promise.resolve((back.push(commit), null)) } });
  await untilBuilt(factory);
  await factory.answer('review-pipeline');
  await factory.answer('review-ticket');
  await factory.answer('publish');
  const good = await factory.deps.repository.head();
  works = false;
  await untilBuilt(factory);
  await factory.answer('review-ticket');
  await factory.answer('publish');
  assert.deepEqual(await kinds(factory), ['rollback']);
  await factory.answer('rollback');
  assert.deepEqual(back, [good]);
  assert.deepEqual(await kinds(factory), []);
});

test('un archivo de GitHub inseguro o incompleto vuelve al encargado', async () => {
  const { parse } = await import('yaml');
  const problem = (change: Parameters<typeof workflow>[0]) => {
    const source = workflow({ uses: `actions/checkout@${SHA}`, ...change });
    return workflowProblem(parse(source), source) ?? '';
  };
  assert.equal(problem({}), '');
  assert.match(problem({ on: '[pull_request_target]' }), /código sin revisar/);
  assert.match(problem({ top: '' }), /permissions/);
  assert.match(problem({ run: 'publicar ${{ secrets.TOKEN_SITIO }}' }), /nadie ha aprobado/);
  assert.match(problem({ run: 'echo "${{ github.event.pull_request.title }}"' }), /cualquiera puede escribir/);
  assert.match(problem({ uses: 'actions/checkout@v6' }), /no está fijada/);
  assert.match(problem({ timeout: 'name: x' }), /timeout-minutes/);
  const factory = await releasing({ pipeline: pipeline(workflow().replace(COMMANDS[0] ?? '', 'true')) }, { remote: fakeRemote().remote });
  await assert.rejects(factory.advance(), /no corren estos comandos, tal cual: node --check/);
});

test('solo el encargado de publicación puede escribir en .github', () => {
  assert.deepEqual(filesOutside(['.github/workflows/a.yml', 'docs/publicacion.md'], PIPELINE_PATHS), []);
  assert.deepEqual(filesOutside(['.github/workflows/a.yml'], ['.github/**', '**']), ['.github/workflows/a.yml']);
  assert.deepEqual(filesOutside(['factory.config.json', '.github/CODEOWNERS'], PIPELINE_PATHS), ['factory.config.json', '.github/CODEOWNERS']);
});

test('un control que falla pesa más que uno pendiente', () => {
  const check = (name: string, bucket: string) => ({ name, bucket });
  assert.equal(checksState([]).state, 'none');
  assert.deepEqual(checksState([check('a', 'pending'), check('b', 'fail')]), { state: 'fail', names: ['b'] });
  assert.equal(checksState([check('a', 'pass'), check('b', 'pending')]).state, 'pending');
});

test('sube justo lo aprobado y se niega si GitHub tiene algo que aquí falta', { skip: process.platform === 'win32' }, async () => {
  const { repo } = await newFactory();
  const bare = await mkdtemp(join(tmpdir(), 'factory-remoto-'));
  await git(bare, 'init', '--bare', '--quiet');
  await git(repo, 'remote', 'add', 'origin', bare);
  const head = (await git(repo, 'rev-parse', 'HEAD')).trim();
  const log = join(bare, 'gh.log');
  const gh = join(bare, 'gh');
  await writeFile(gh, `#!/bin/sh\necho "$@" >> ${log}\ncase "$1 $2" in "pr create") cat >> ${log}; echo https://github.test/1;; "api "*) echo '{"check_runs":[{"name":"tipos","status":"completed","conclusion":"failure","details_url":"https://github.test/job/7"}]}';; "run view") echo "falta un tipo";; esac\n`);
  await chmod(gh, 0o755);
  const remote = gitHub(repo, { remote: 'origin', branch: 'main' }, gh);
  await remote.push(head);
  await remote.requireCurrent(head);
  assert.equal(await remote.openPull('T001', head, 'T001: Sumar', 'Qué cambia'), 'https://github.test/1');
  assert.equal((await git(bare, 'rev-parse', 'factory/T001')).trim(), head);
  assert.match(await readFile(log, 'utf8'), /--head factory\/T001 --base main[^]*Qué cambia/);
  assert.deepEqual(await remote.checks(head), { state: 'fail', detail: 'tipos:\nfalta un tipo\n' });
  const ahead = (await git(repo, 'commit-tree', `${head}^{tree}`, '-p', head, '-m', 'otro')).trim();
  await remote.push(ahead);
  await assert.rejects(remote.requireCurrent(head), /git pull origin main/);
});

async function site(t: TestContext, version: () => string) {
  const server = createServer((_, response) => response.end(version()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

test('publicar no termina hasta que la aplicación muestra la versión aprobada', async (t) => {
  let shown = 'vieja';
  const url = await site(t, () => shown);
  const ran: string[] = [];
  const commands = { run: (command: string) => { ran.push(command); setTimeout(() => { shown = SHA; }, 60); return Promise.resolve({ ok: true, output: '' }); } };
  const production = { run: 'publicar {commit}', url, version: url, waitSeconds: 5, rollback: null };
  assert.equal(await publisher(production, commands, '.', 20).publish(SHA), null);
  assert.deepEqual(ran, [`publicar ${SHA}`]);
  shown = 'vieja';
  assert.match((await publisher({ ...production, run: null, waitSeconds: 0.1 }, commands, '.', 20).publish(SHA)) ?? '', /no muestra la versión aaaaaaa/);
  assert.match((await publisher(production, { run: () => Promise.resolve({ ok: false, output: 'sin permiso' }) }, '.', 20).publish(SHA)) ?? '', /sin permiso/);
  assert.match((await publisher(production, commands, '.').rollback(SHA)) ?? '', /no tiene un comando/);
});

test('lo que sale en un pull request no lleva carpetas de este computador', () => {
  const folders = ['C:\\Users\\Ana', 'C:\\Users\\Ana\\Desktop\\tienda', '/'];
  assert.equal(withoutFolders('Abrí C:\\Users\\Ana\\Desktop\\tienda\\a.js y c:/users/ana/b.js en /pedidos', folders), 'Abrí …\\a.js y …/b.js en /pedidos');
});
