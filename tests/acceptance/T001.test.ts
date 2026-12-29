import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ENV, execute, type ProcessResult } from '../../src/adapters/process.ts';
import { newRepo, write } from '../support.ts';

const engine = join(import.meta.dirname, '..', '..');
const FAILURE = 'No se pudo leer la versión de la fábrica.';
const FAILED: ProcessResult = { code: 1, stdout: '', stderr: `${FAILURE}\n` };
const manifest = JSON.parse(await readFile(join(engine, 'package.json'), 'utf8')) as { version: string };

const folders: string[] = [];
after(() => Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true, maxRetries: 5 }))));

async function newFolder(files: Readonly<Record<string, string>> = {}): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'factory-t001-'));
  folders.push(folder);
  await write(folder, files);
  return folder;
}

/** Los avisos propios de Node se apagan: aquí solo importa lo que escribe la fábrica. */
const run = (cwd: string, { from = engine, words = [], env = {} }: { from?: string; words?: readonly string[]; env?: NodeJS.ProcessEnv } = {}): Promise<ProcessResult> =>
  execute(process.execPath, [join(from, 'src', 'cli.ts'), 'version', ...words], { cwd, env: { ...ENV, NODE_NO_WARNINGS: '1', ...env }, timeoutMs: 60_000 });

function assertVersion(result: ProcessResult, version = manifest.version): void {
  assert.equal(result.stdout, `${version}\n`);
  assert.equal(result.code, 0);
}

/** Copia de la fábrica con las mismas dependencias. Con `null` queda sin package.json. */
async function copyFactory(packageJson: string | null): Promise<string> {
  const copy = await newFolder(packageJson === null ? {} : { 'package.json': packageJson });
  await cp(join(engine, 'src'), join(copy, 'src'), { recursive: true });
  const zod = fileURLToPath(import.meta.resolve('zod'));
  const modules = zod.slice(0, zod.lastIndexOf('node_modules') + 'node_modules'.length);
  await symlink(modules, join(copy, 'node_modules'), 'junction');
  return copy;
}

const withVersion = (version: unknown): string => JSON.stringify({ ...manifest, version });

const contents = async (folder: string): Promise<Record<string, string>> =>
  Object.fromEntries(await Promise.all((await readdir(folder, { recursive: true, withFileTypes: true })).map(async (entry) => {
    const path = join(entry.parentPath, entry.name);
    return [path, entry.isFile() ? await readFile(path, 'utf8') : 'no es un archivo'] as const;
  })));

/** Un «claude» que se puede arrancar por su nombre y solo escribe en `mark`. */
async function fakeClaude(folder: string, mark: string): Promise<void> {
  if (process.platform !== 'win32') {
    const file = join(folder, 'claude');
    await writeFile(file, `#!/bin/sh\necho arranque >> "${mark}"\n`);
    await chmod(file, 0o755);
    return;
  }
  // Sin shell, Windows solo encuentra ejecutables .exe: se compila uno con el PowerShell del sistema.
  const quoted = (text: string): string => `'${text.replaceAll("'", "''")}'`;
  const source = `public class Program { public static void Main() { System.IO.File.AppendAllText(@"${mark}", "arranque"); } }`;
  const script = `Add-Type -TypeDefinition ${quoted(source)} -OutputAssembly ${quoted(join(folder, 'claude.exe'))} -OutputType ConsoleApplication`;
  const env = Object.fromEntries(Object.entries(ENV).filter(([name]) => name.toUpperCase() !== 'PSMODULEPATH'));
  const built = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { cwd: folder, env, timeoutMs: 60_000 });
  assert.equal(built.code, 0, built.stderr);
}

test('T001-C1: en un repositorio sin configurar muestra la versión de la fábrica y no la del proyecto', async () => {
  const repo = await newRepo({ 'package.json': '{"type":"module","version":"9.9.9"}\n' });
  assertVersion(await run(repo));
});

test('T001-C1: las palabras después de version se ignoran', async () => {
  assertVersion(await run(await newFolder(), { words: ['algo'] }));
});

test('T001-C2: funciona en una carpeta vacía fuera de cualquier repositorio', async () => {
  const folder = await newFolder();
  assert.notEqual((await execute('git', ['rev-parse', '--show-toplevel'], { cwd: folder })).code, 0, 'la carpeta temporal está dentro de un repositorio');
  assertVersion(await run(folder));
});

test('T001-C3: funciona aunque factory.config.json esté dañado en el último commit', async () => {
  const repo = await newRepo({ 'factory.config.json': '{ esto no es json' });
  assertVersion(await run(repo));
});

test('T001-C4: muestra la versión sin arrancar claude', async () => {
  const bin = await newFolder();
  const mark = join(bin, 'marca.txt');
  await fakeClaude(bin, mark);
  const path = Object.keys(ENV).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  const env = { [path]: `${bin}${delimiter}${ENV[path] ?? ''}` };
  const folder = await newFolder();

  // Sin esta comprobación, un «claude» de prueba que no sirve haría pasar la prueba siempre.
  await execute('claude', ['--version'], { cwd: folder, env: { ...ENV, ...env }, timeoutMs: 60_000 });
  assert.match(await readFile(mark, 'utf8'), /arranque/);
  await rm(mark);

  assertVersion(await run(folder, { env }));
  assert.deepEqual((await readdir(bin)).filter((name) => name === 'marca.txt'), []);
});

test('T001-C5: dos veces a la vez muestran la versión y no tocan la carpeta', async () => {
  const folder = await newFolder({ 'package.json': '{"version":"9.9.9"}\n', 'notas.txt': 'Año nuevo: revisión\n' });
  const before = await contents(folder);
  assert.equal(Object.keys(before).length, 2);
  const results = await Promise.all([run(folder), run(folder)]);
  for (const result of results) assertVersion(result);
  assert.deepEqual(await contents(folder), before);
});

/** Se carga dentro de cada prueba: si el módulo falta, las demás pruebas corren igual. */
async function assertRejected(folder: string): Promise<void> {
  const { factoryVersion } = await import('../../src/adapters/version.ts');
  await assert.rejects(factoryVersion(folder), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.message, FAILURE);
    return true;
  });
}

test('T001-C6: factoryVersion rechaza un package.json dañado con el mensaje acordado', async () => {
  await assertRejected(await newFolder({ 'package.json': '{ esto no es json' }));
});

test('T001-C6: factoryVersion rechaza un package.json que no existe o no se puede leer', async () => {
  await assertRejected(await newFolder());
  const folder = await newFolder();
  await mkdir(join(folder, 'package.json'));
  await assertRejected(folder);
});

test('T001-C6: factoryVersion devuelve el valor exacto de la carpeta que recibe', async () => {
  const { factoryVersion } = await import('../../src/adapters/version.ts');
  assert.equal(await factoryVersion(await newFolder({ 'package.json': '{"version":"3.4.5-prueba.1"}' })), '3.4.5-prueba.1');
});

test('T001-C7: sin package.json solo dice que no pudo leer la versión, y al reponerlo funciona', async () => {
  const copy = await copyFactory(null);
  const folder = await newFolder({ 'package.json': '{"version":"9.9.9"}\n' });
  assert.deepEqual(await run(folder, { from: copy }), FAILED);
  await writeFile(join(copy, 'package.json'), withVersion('3.4.5'));
  assertVersion(await run(folder, { from: copy }), '3.4.5');
});

for (const [name, version] of [['falta', undefined], ['está vacía', ''], ['es el número 16', 16]] as const) {
  test(`T001-C8: el comando falla con el mensaje acordado si la versión ${name}`, async () => {
    const copy = await copyFactory(withVersion(version));
    assert.deepEqual(await run(await newFolder(), { from: copy }), FAILED);
  });
}

test('T001-C8: una copia con una versión válida muestra la suya', async () => {
  const copy = await copyFactory(withVersion('3.4.5-prueba.1'));
  assertVersion(await run(await newFolder(), { from: copy }), '3.4.5-prueba.1');
});

test('T001-C8: factoryVersion rechaza cualquier versión que no sea un texto con contenido', async () => {
  for (const packageJson of ['{}', '{"version":""}', '{"version":16}', '{"version":0}', '{"version":null}', '{"version":true}', '{"version":["1.0.0"]}', '{"version":{}}', 'null']) {
    await assertRejected(await newFolder({ 'package.json': packageJson }));
  }
});
