import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { projectCommands, shellCommands } from '../../src/adapters/commands.ts';
import { cleanEnv } from '../../src/adapters/process.ts';
import { git } from '../../src/adapters/git.ts';
import { launch } from '../../src/adapters/launch.ts';
import { inspectProject } from '../../src/adapters/prepare.ts';
import { configSchema } from '../../src/core/config.ts';
import { isolationSchema } from '../../src/core/isolation.ts';
import { prepareConfig } from '../../src/core/prepare.ts';
import { redProblem } from '../../src/workflow/acceptance.ts';
import { type Language, LANGUAGES } from '../languages.ts';
import { config, delivery, newFactory, newRepo, ticketDraft, untilBuilt, write } from '../support.ts';

/** Los que descargan mucho corren aparte, en GitHub y con LENGUAJES=todos. */
const QUICK = ['Python', 'Go'];
const all = process.env['LENGUAJES'];
/** Dentro de la imagen oficial de cada uno, sin usar lo que tenga este computador. */
const isolated = process.env['AISLADO'] === 'si';
const installed = (tool: string): boolean => {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [tool], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const skipOf = (name: string, { tool }: Language): string | false => {
  if (all === undefined ? !QUICK.includes(name) : all !== 'todos' && !all.split(',').includes(name)) return 'corre con LENGUAJES=todos';
  if (isolated) return name === 'Flutter' ? 'no hay una imagen oficial' : false;
  return installed(tool) ? false : `aquí no está instalado ${tool}`;
};

/** Lo que `preparar` deja en un proyecto recién creado. */
async function prepared(files: Language['files']): Promise<ReturnType<typeof configSchema.parse>> {
  const repo = await newRepo(files);
  for (const extra of ['package.json', 'src/index.js']) await rm(join(repo, extra));
  await git(repo, 'commit', '-qam', 'sin Node');
  const { config: raw, gaps } = prepareConfig({ ...(await inspectProject(repo)), docker: isolated }, { business: 'x', size: '', delicate: '', rules: '', pulls: false, url: '' });
  assert.doesNotMatch(gaps.join('\n'), /gitignore/);
  return configSchema.parse(raw);
}

for (const [name, language] of Object.entries(LANGUAGES)) {
  test(`${name}: las pruebas nacen en rojo, detectan el error y pasan con la solución`, { skip: skipOf(name, language), timeout: 900_000 }, async () => {
    const made = await prepared(language.files);
    assert.deepEqual(made.gates.map((gate) => gate.name), language.gates);
    const { separator, paths } = made.acceptance;
    const factory = await newFactory({
      tickets: () => ({ tickets: [{ ...ticketDraft, files: [language.solution] }] }),
      async tests(_, cwd) {
        await write(cwd, { [language.test]: language.body(`T001${separator}C1`) });
        return { summary: 'Listas', already: [], offScreen: [], later: [] };
      },
      build: (_, cwd, call) => write(cwd, { [language.solution]: language.code(call === 0 ? '-' : '+') }).then(() => delivery),
    }, { setup: made.setup, gates: made.gates, acceptance: made.acceptance, lessons: made.lessons, profiles: made.profiles, limits: { ...config.limits, minutes: 10 } }, language.files);
    const commands = made.isolation === null ? shellCommands(10, cleanEnv(['COMPOSER_ALLOW_SUPERUSER'])) : projectCommands(made, 10);
    Object.assign(factory.deps, { commands });
    await untilBuilt(factory);
    const { run } = await factory.ticket();
    // En varios lenguajes el control de pruebas corre todas, también las de aceptación.
    assert.match(run.failures[0]?.source ?? '', /aceptación|pruebas/, JSON.stringify(run));
    assert.equal(run.status, 'ready', JSON.stringify(run));
    assert.equal(run.failures.length, 1, JSON.stringify(run));
    // Un nombre que no existe no cuenta como prueba en rojo.
    const copy = await newRepo({ ...language.files, [language.test]: language.body(`T001${separator}C1`), [language.solution]: language.code('+') });
    if (made.setup !== null) await commands.run(made.setup, copy, { network: true });
    const missing = { id: 'T001', criteria: [{ id: 'C7', given: 'a', when: 'b', then: 'c' }] };
    assert.match((await redProblem(missing, [], copy, { commands, config: made })) ?? '', /no encontró ninguna prueba|ya pasa/);
    assert.ok(paths.length > 0);
  });
}

for (const [name, image, start, port] of [['Python', 'python:3.13-bookworm', 'python -m http.server 4741 --bind 127.0.0.1', 4741], ['PHP', 'composer:2', 'php -S 127.0.0.1:4742', 4742]] as const) {
  test(`${name}: la página se puede abrir aislada, aunque su imagen no traiga Node`, { skip: isolated ? false : 'corre con AISLADO=si', timeout: 300_000 }, async () => {
    const cwd = await newRepo({ 'grande.txt': 'x'.repeat(300_000) });
    const url = `http://127.0.0.1:${port}/grande.txt`;
    const app = await launch({ start, url, waitSeconds: 120 }, cwd, { isolation: isolationSchema.parse({ image }), env: [] });
    assert.ok(!('problem' in app), JSON.stringify(app));
    const sizes = await Promise.all(Array.from({ length: 12 }, async () => (await (await fetch(url)).text()).length));
    await app.stop();
    assert.deepEqual(sizes, sizes.map(() => 300_000));
  });
}
