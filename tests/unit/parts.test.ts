import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { shellCommands } from '../../src/adapters/commands.ts';
import { cleanEnv } from '../../src/adapters/process.ts';
import { configSchema } from '../../src/core/config.ts';
import { commandsSchema, type Found, prepareConfig, type Told } from '../../src/core/prepare.ts';
import { projectCommands } from '../../src/core/release.ts';
import { ranNothing } from '../../src/core/tooling.ts';
import { foundIn } from '../found.ts';
import { newRepo } from '../support.ts';

const told: Told = { business: 'x', size: '', delicate: '', rules: '', pulls: false, url: '' };
const prepared = (found: Found, commands?: Told['commands']) => {
  const { config, gaps } = prepareConfig(found, { ...told, commands });
  return { made: configSchema.parse(config), gaps: gaps.join('\n') };
};
const PYTHON = '[project]\ndependencies = ["fastapi"]\n[project.optional-dependencies]\ndev = ["pytest", "mypy"]\n';
const NODE = JSON.stringify({ scripts: { dev: 'vite', lint: 'eslint .', test: 'vitest run' }, dependencies: { vite: '8' }, devDependencies: { vitest: '4' } });

test('un proyecto con dos lenguajes en carpetas pasa los controles de ambos', () => {
  const { made, gaps } = prepared(foundIn({ 'server/pyproject.toml': PYTHON, 'web/package.json': NODE }, { files: ['web/package-lock.json'], docker: true }));
  assert.equal(made.setup, 'cd "web" && npm ci && cd ".." && cd "server" && python3 -m venv .venv && .venv/bin/python -m pip install -q -e ".[dev]"');
  assert.deepEqual(made.gates.map(({ name }) => name), ['linter de web', 'pruebas de web', 'tipos de server', 'pruebas de server']);
  assert.ok(made.gates.every(({ run }) => run.startsWith('cd "')));
  assert.deepEqual([made.acceptance.paths, made.lessons.paths, (made.app as { start: string }).start], [['web/tests/acceptance/**'], ['web/tests/lessons/**'], 'cd "web" && npm run dev']);
  assert.match(gaps, /2 partes: Node en web\/, Python en server\/[^]*solo en Node/);
  assert.match(gaps, /ninguna imagen oficial/);
  assert.equal(made.isolation, null);
});

test('los módulos, ejemplos y carpetas generadas no cuentan como otra parte', () => {
  const flutter = 'name: x\ndependencies:\n  flutter:\n    sdk: flutter\n';
  const { made, gaps } = prepared(foundIn({ 'pubspec.yaml': flutter, 'android/settings.gradle': '', 'android/app/build.gradle': '', 'docs/requirements.txt': 'sphinx' }));
  assert.doesNotMatch(gaps, /partes/);
  assert.deepEqual([made.app, made.style, Object.keys(made.profiles)], [null, 'DESIGN.md', ['backend', 'frontend']]);
});

test('en Android las pruebas van al módulo de la aplicación', () => {
  const { made } = prepared(foundIn({ 'settings.gradle.kts': '', 'build.gradle.kts': 'alias(libs.plugins.android.application) apply false', 'app/build.gradle.kts': 'alias(libs.plugins.android.application)' }, { files: ['gradlew', 'app/src/main/java/x/Main.kt'], windows: true }));
  assert.deepEqual([made.acceptance.run, made.acceptance.paths], ['gradlew.bat :app:testDebugUnitTest --tests "acceptance.*"', ['app/src/test/kotlin/acceptance/**']]);
});

test('una tecnología que el programa no conoce se prepara con sus comandos oficiales', () => {
  const found = foundIn({}, { files: ['mix.exs', 'lib/x.ex'] });
  assert.throws(() => prepared(found), /No reconozco[^]*commands/);
  const commands = commandsSchema.parse({
    setup: 'mix deps.get', gates: [{ name: 'pruebas', run: 'mix test' }],
    acceptance: { run: 'mix test test/acceptance', one: null, paths: ['test/acceptance/**'] }, lessons: { run: 'mix test test/lessons', paths: ['test/lessons/**'] },
  });
  const { made } = prepared(found, commands);
  assert.deepEqual([made.setup, made.gates[0]?.run, made.acceptance.run], ['mix deps.get', 'mix test', 'mix test test/acceptance']);
});

test('sin una herramienta de pruebas se dice cuál falta, y lo que Git no ignora también', () => {
  assert.throws(() => prepared(foundIn({ 'requirements.txt': 'flask' })), /no tiene pytest/);
  assert.match(prepared(foundIn({ 'go.mod': 'module x', 'Cargo.toml': '[package]' }, { unignored: ['target'] })).gaps, /\.gitignore[^]*target/);
});

test('sin archivos de pruebas no se corre nada, y un archivo que nadie lee no pasa por prueba', async () => {
  const repo = await newRepo();
  const commands = shellCommands(1, cleanEnv([]));
  const paths = ['tests/acceptance_*.rs'];
  assert.equal((await commands.run('node -e "process.exit(1)"', repo, { paths })).ok, true);
  await writeFile(join(repo, 'src', 'acceptance_x.rs'), '');
  assert.equal((await commands.run('node -e "process.exit(1)"', repo, { paths: ['src/acceptance_*.rs'] })).ok, false);
  assert.ok(ranNothing('============ 1 deselected in 0.01s ============') && ranNothing('> No tests found for given includes: [x]'));
  assert.ok(!ranNothing('===== 1 failed, 1 deselected in 0.01s =====') && !ranNothing('1) Class T001Test cannot be found in x.php\n\nNo tests executed!'));
});

test('en GitHub los comandos corren en Linux y una carpeta sin pruebas no lo daña', () => {
  const { made } = prepared(foundIn({ 'requirements.txt': 'pytest' }, { windows: true }));
  assert.match(made.setup ?? '', /\.venv\\Scripts\\python/);
  const lines = projectCommands(made);
  assert.ok(lines.every((line) => !line.includes('Scripts')));
  assert.match(lines.at(-1) ?? '', /^if \[ -n "\$\(git ls-files ':\(glob\)tests\/acceptance\/\*\*'\)" \]; then \.venv\/bin\/python -m pytest/);
});
