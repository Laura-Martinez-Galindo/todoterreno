import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Config } from '../core/config.ts';
import { containerArguments, imagesOf } from '../core/isolation.ts';
import { ENV, execute } from './process.ts';
import { openServices, removeAbandoned } from './services.ts';

export type Isolation = Config['isolation'];
interface Call {
  readonly file: string;
  readonly args: readonly string[];
  readonly shell: boolean;
  readonly env: NodeJS.ProcessEnv;
  /** Cerrar el programa `docker` no cierra el contenedor ni sus servicios. */
  readonly stop: () => Promise<void>;
}
interface Need {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  /** Variables que nombró la persona. Al contenedor no le llega ninguna otra. */
  readonly named: readonly string[];
  readonly network?: boolean;
  readonly port?: number;
}

const owner = (): string | null => (process.platform === 'linux' ? `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}` : null);

const CACHE = join(homedir(), '.cache', 'todoterreno', 'npm');

/** Prepara un comando para correrlo en un contenedor, o directamente si el proyecto no pidió aislar. */
export async function callFor(command: string, isolation: Isolation, { cwd, env, named, network = false, port }: Need): Promise<Call> {
  if (isolation === null) return { file: command, args: [], shell: true, env, stop: () => Promise.resolve() };
  const installs = network && port === undefined;
  if (installs) await mkdir(CACHE, { recursive: true });
  const { image, services, variables } = isolation;
  // Instalar no necesita la base de datos, y abrirla toma tiempo.
  const around = installs ? { networks: ['bridge'], close: () => Promise.resolve() } : await openServices(services, port !== undefined);
  const name = `todoterreno-${randomUUID()}`;
  const args = containerArguments({ name, image, cwd, command, env: named.filter((item) => item in ENV), variables, networks: around.networks, user: owner(), port: port ?? null, cache: installs ? CACHE : null });
  return { file: 'docker', args, shell: false, env: ENV, stop: async () => { await execute('docker', ['rm', '--force', name], { cwd: tmpdir() }).catch(() => null); await around.close(); } };
}

/** Falla si aquí todavía no se puede aislar. No descarga nada: eso lo decide la persona. */
export async function requireContainer(isolation: Isolation): Promise<void> {
  if (isolation === null) return;
  const ask = (...args: string[]): Promise<boolean> => execute('docker', args, { cwd: tmpdir(), timeoutMs: 30_000 }).then(({ code }) => code === 0, () => false);
  if (!(await ask('info'))) throw new Error('Docker no está abierto o no está instalado en este computador. Ábrelo y vuelve a intentarlo.');
  for (const image of imagesOf(isolation)) if (!(await ask('image', 'inspect', image))) throw new Error(`Falta descargar una imagen para correr aislado el código de los agentes. Hazlo una vez con: docker pull ${image}`);
}

const PROBE = `
import { readFile, writeFile } from 'node:fs/promises';
const tried = async (work) => { try { return String(await work()); } catch { return 'no'; } };
const [secret, planted] = JSON.parse(await readFile('rutas.json', 'utf8'));
console.log(JSON.stringify({
  read: await tried(() => readFile(secret, 'utf8')),
  write: await tried(() => writeFile(planted, 'hola').then(() => 'escribió')),
  web: await tried(() => fetch('https://registry.npmjs.org/', { signal: AbortSignal.timeout(5000) }).then(() => 'salió')),
}));
await writeFile('adentro.txt', 'hola');
`;

/** Corre un programa hostil de mentira donde correrán los controles: no debe leer tus archivos, escribir afuera ni salir a internet. */
export async function checkContainer(isolation: Isolation): Promise<void> {
  if (isolation === null) return;
  await requireContainer(isolation);
  await removeAbandoned();
  const [outside, inside] = [await mkdtemp(join(homedir(), '.todoterreno-prueba-')), await mkdtemp(join(tmpdir(), 'factory-contenedor-'))];
  const [mark, secret, planted] = [randomUUID(), join(outside, 'secreto.txt'), join(outside, 'escrito.txt')];
  const call = await callFor('node prueba.mjs', isolation, { cwd: inside, env: ENV, named: [] });
  try {
    await writeFile(secret, mark);
    await writeFile(join(inside, 'rutas.json'), JSON.stringify([secret, planted]));
    await writeFile(join(inside, 'prueba.mjs'), PROBE);
    const { code, stdout, stderr } = await execute(call.file, call.args, { cwd: inside, env: call.env, timeoutMs: 120_000 });
    const there = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
    if (code !== 0) throw new Error(`El contenedor no pudo correr un programa sencillo: ${stderr.trim() || stdout.trim()}`);
    if (!(await there(join(inside, 'adentro.txt')))) throw new Error('El contenedor no pudo escribir en la copia de trabajo, así que ningún control serviría.');
    if (stdout.includes(mark) || (await there(planted))) throw new Error('El código aislado llegó a tus archivos. No uses la fábrica en este computador.');
    if (stdout.includes('salió')) throw new Error('El código aislado salió a internet. No uses la fábrica en este computador.');
  } finally {
    await call.stop();
    await rm(outside, { recursive: true, force: true });
    await rm(inside, { recursive: true, force: true, maxRetries: 5 });
  }
}
