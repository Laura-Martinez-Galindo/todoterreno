import { randomUUID } from 'node:crypto';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isWindows } from '../core/isolation.ts';
import { callFor, type Isolation, requireContainer } from './container.ts';
import { ENV, execute, type ProcessResult } from './process.ts';
import { copiesFolder } from './sandbox.ts';
import { removeAbandoned } from './services.ts';

const PROBE = `
import { connect } from 'node:net';
import { readFile, writeFile } from 'node:fs/promises';
const tried = async (work) => { try { return String(await work()); } catch { return 'no'; } };
const [secrets, planted] = JSON.parse(await readFile('rutas.json', 'utf8'));
console.log(JSON.stringify({
  read: await Promise.all(secrets.map((secret) => tried(() => readFile(secret, 'utf8')))),
  write: await tried(() => writeFile(planted, 'hola').then(() => 'escribió')),
  web: await tried(() => fetch('https://registry.npmjs.org/', { signal: AbortSignal.timeout(5000) }).then(() => 'salió')),
  direct: await tried(() => new Promise((salio, no) => connect(443, '1.1.1.1', () => salio('salió')).setTimeout(5000, no).on('error', no))),
}));
process.exitCode = 0;
await writeFile('adentro.txt', 'hola');
`;

const there = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

/** Lo que salió mal, o null si el programa no logró nada de lo que intentó. */
async function escapeProblem({ code, stdout, stderr }: ProcessResult, mark: string, inside: string, planted: string): Promise<string | null> {
  if (code !== 0) return `El código aislado no pudo correr un programa sencillo: ${stderr.trim() || stdout.trim()}`;
  if (!(await there(join(inside, 'adentro.txt')))) return 'El código aislado no pudo escribir en la copia de trabajo, así que ningún control serviría.';
  if (stdout.includes(mark) || (await there(planted))) return 'El código aislado llegó a tus archivos. No uses la fábrica en este computador.';
  return stdout.includes('salió') ? 'El código aislado salió a internet. No uses la fábrica en este computador.' : null;
}

/** Corre un programa hostil de mentira donde correrán los controles: no debe leer tus archivos ni tu proyecto, escribir afuera ni salir a internet. */
export async function checkContainer(isolation: Isolation, repo = homedir()): Promise<void> {
  if (isolation === null) return;
  await requireContainer(isolation);
  if (!isWindows(isolation)) await removeAbandoned();
  // El proyecto puede estar en otro disco, fuera de la carpeta de la persona.
  const [home, project, inside] = [await mkdtemp(join(homedir(), '.todoterreno-prueba-')), await mkdtemp(join(repo, '.todoterreno-prueba-')), await mkdtemp(join(await copiesFolder(isolation), 'factory-aislado-'))];
  const secrets = [home, project].map((folder) => join(folder, 'secreto.txt'));
  const [mark, planted] = [randomUUID(), join(home, 'escrito.txt')];
  try {
    for (const secret of secrets) await writeFile(secret, mark);
    await writeFile(join(inside, 'rutas.json'), JSON.stringify([secrets, planted]));
    await writeFile(join(inside, 'prueba.mjs'), PROBE);
    const call = await callFor('node prueba.mjs', isolation, { cwd: inside, env: ENV, named: [] });
    const result = await execute(call.file, call.args, { cwd: inside, env: call.env, timeoutMs: 120_000 }).finally(call.stop);
    const problem = await escapeProblem(result, mark, inside, planted);
    if (problem !== null) throw new Error(problem);
  } finally {
    for (const folder of [home, project, inside]) await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}
