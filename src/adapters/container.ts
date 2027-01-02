import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Config } from '../core/config.ts';
import { containerArguments, type Docker, imagesOf, isWindows } from '../core/isolation.ts';
import { ENV, execute } from './process.ts';
import { requireSandbox, sandboxed } from './sandbox.ts';
import { openServices } from './services.ts';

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
  if (isWindows(isolation)) {
    const values = Object.fromEntries(named.flatMap((name) => (ENV[name] === undefined ? [] : [[name, ENV[name]]])));
    return { ...(await sandboxed(command, { cwd, values: { ...isolation.variables, ...values }, internet: installs, reads: isolation.reads })), shell: false };
  }
  return contained(command, isolation, { cwd, named, installs, port: port ?? null });
}

/** Lo que se descarga para los controles queda en la copia de trabajo, y Git no debe verlo ni limpiarlo. */
async function ownFolder(cwd: string): Promise<void> {
  await mkdir(join(cwd, '.factory'), { recursive: true });
  await writeFile(join(cwd, '.factory', '.gitignore'), '*\n');
}

async function contained(command: string, { image, services, variables }: Docker, { cwd, named, installs, port }: { readonly cwd: string; readonly named: readonly string[]; readonly installs: boolean; readonly port: number | null }): Promise<Call> {
  if (installs) await Promise.all([mkdir(CACHE, { recursive: true }), ownFolder(cwd)]);
  // Instalar no necesita la base de datos, y abrirla toma tiempo.
  const around = installs ? { networks: ['bridge'], close: () => Promise.resolve() } : await openServices(services, port !== null);
  const name = `todoterreno-${randomUUID()}`;
  const args = containerArguments({ name, image, cwd, command, env: named.filter((item) => item in ENV), variables, networks: around.networks, user: owner(), port, cache: installs ? CACHE : null });
  return { file: 'docker', args, shell: false, env: ENV, stop: async () => { await execute('docker', ['rm', '--force', name], { cwd: tmpdir() }).catch(() => null); await around.close(); } };
}

/** Falla si aquí todavía no se puede aislar. No descarga nada: eso lo decide la persona. */
export async function requireContainer(isolation: Isolation): Promise<void> {
  if (isolation === null) return;
  if (isWindows(isolation)) return requireSandbox();
  const ask = (...args: string[]): Promise<boolean> => execute('docker', args, { cwd: tmpdir(), timeoutMs: 30_000 }).then(({ code }) => code === 0, () => false);
  if (!(await ask('info'))) throw new Error('Docker no está abierto o no está instalado en este computador. Ábrelo y vuelve a intentarlo.');
  for (const image of imagesOf(isolation)) if (!(await ask('image', 'inspect', image))) throw new Error(`Falta descargar una imagen para correr aislado el código de los agentes. Hazlo una vez con: docker pull ${image}`);
}
