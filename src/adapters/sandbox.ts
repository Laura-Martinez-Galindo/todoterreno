import { cp, mkdir } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { SandboxManager } from '@anthropic-ai/sandbox-runtime';
import type { Config } from '../core/config.ts';
import { fromHome, isWindows } from '../core/isolation.ts';

/**
 * Aislar en Windows sin Docker, con sandbox-runtime de Anthropic: cada comando corre con otra cuenta de Windows,
 * que no entra a la carpeta de la persona, solo escribe en la copia de trabajo y no sale a internet.
 */
interface Need {
  readonly cwd: string;
  /** Variables con su valor. Lo demás no llega. */
  readonly values: Readonly<Record<string, string>>;
  /** Instalar librerías necesita internet; probar y abrir la aplicación, no. */
  readonly internet: boolean;
  /** Carpetas de la persona que se pueden leer, además de los navegadores. */
  readonly reads: readonly string[];
}
interface Ready {
  readonly file: string;
  readonly args: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  readonly stop: () => Promise<void>;
}

/** Fuera de la carpeta de la persona: adentro, la otra cuenta ni siquiera puede llegar hasta la copia. */
const ROOT = join(process.env.PUBLIC ?? tmpdir(), 'todoterreno');
const CACHE = join(ROOT, 'npm');
const TOOLS = join(ROOT, 'bin');
/** Donde Playwright guarda sus navegadores. Con lo que nombre `reads`, es lo único de la carpeta de la persona que se puede leer. */
const BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(process.env.LOCALAPPDATA ?? homedir(), 'ms-playwright');

const INSTALL = 'Falta preparar el aislamiento de este computador. Es una sola vez y Windows pide permiso de administrador: factory aislar';

/** Dónde se abren las copias de trabajo. */
export async function copiesFolder(isolation: Config['isolation']): Promise<string> {
  if (!isWindows(isolation)) return tmpdir();
  await mkdir(ROOT, { recursive: true });
  return ROOT;
}

/** Se carga solo cuando hace falta: los demás proyectos no lo usan. */
const library = () => import('@anthropic-ai/sandbox-runtime');

/** El programa admite una sola copia a la vez por proceso. Los comandos de la misma copia la comparten. */
let open: { readonly key: string; users: number; readonly ready: Promise<typeof SandboxManager> } | null = null;

async function start({ cwd, internet, reads }: Need): Promise<typeof SandboxManager> {
  const { SandboxManager: manager, VENDORED_SRT_WIN_EXE: path } = await library();
  await mkdir(CACHE, { recursive: true });
  await mkdir(BROWSERS, { recursive: true });
  // Adentro, el `taskkill` de Windows no puede cerrar lo que abrió un comando, y Playwright se queda esperando.
  await cp(join(import.meta.dirname, '..', '..', 'windows'), TOOLS, { recursive: true });
  await manager.initialize({
    windows: { srtWin: { path } },
    network: { allowedDomains: [], deniedDomains: [], allowLocalBinding: true },
    filesystem: { denyRead: [], allowRead: [BROWSERS, ...reads.map((path) => resolve(fromHome(path, homedir())))], allowWrite: internet ? [cwd, CACHE] : [cwd], denyWrite: [] },
  }, () => Promise.resolve(internet));
  return manager;
}

async function leave(): Promise<void> {
  if (open === null || --open.users > 0) return;
  const { ready } = open;
  open = null;
  await ready.then((manager) => manager.reset(), () => undefined);
}

export async function sandboxed(command: string, need: Need): Promise<Ready> {
  const key = `${String(need.internet)} ${need.cwd}`;
  if (open !== null && open.key !== key) throw new Error('El aislamiento de Windows solo abre una copia de trabajo a la vez, y otra sigue abierta.');
  open ??= { key, users: 0, ready: start(need) };
  open.users++;
  try {
    const manager = await open.ready;
    const { argv: [file = '', ...args], env } = await manager.wrapWithSandboxArgv(`set "PATH=${TOOLS};%PATH%"&& ${command}`, undefined, undefined, undefined, need.cwd);
    const values = { ...need.values, CI: '1', NODE_NO_WARNINGS: '1', npm_config_cache: CACHE, npm_config_update_notifier: 'false', PLAYWRIGHT_BROWSERS_PATH: BROWSERS };
    args.splice(args.indexOf('--'), 0, ...Object.entries(values).flatMap(([name, value]) => ['--env', `${name}=${value}`]));
    return { file, args, env, stop: leave };
  } catch (error) {
    await leave();
    throw error;
  }
}

/** Falla si este computador todavía no puede aislar. No instala nada. */
export async function requireSandbox(): Promise<void> {
  if (process.platform !== 'win32') throw new Error('`isolation.windows` solo sirve en Windows. En este computador usa Docker.');
  if (`${process.execPath}${sep}`.startsWith(homedir() + sep)) throw new Error('Node está instalado dentro de tu carpeta de usuario, y el aislamiento la cierra completa. Instala Node para todo el computador desde nodejs.org.');
  const { checkWindowsSandboxStatusAsync, resolveSrtWin, VENDORED_SRT_WIN_EXE: path } = await library();
  const { user } = await checkWindowsSandboxStatusAsync({ srtWin: resolveSrtWin({ path }) });
  if (!user.provisioned) throw new Error(INSTALL);
}

/** Crea la cuenta aparte y su bloqueo de internet. Windows le pide permiso a la persona. */
export async function installSandbox(): Promise<boolean> {
  if (process.platform !== 'win32') throw new Error('Esto solo sirve en Windows. En este computador usa Docker.');
  const { installWindowsSandboxAsync, resolveSrtWin, VENDORED_SRT_WIN_EXE: path } = await library();
  const { cancelled } = await installWindowsSandboxAsync({ srtWin: resolveSrtWin({ path }), allowLoopback: true, skipProfileGrant: true });
  return cancelled !== true;
}
