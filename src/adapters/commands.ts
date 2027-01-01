import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from '../core/config.ts';
import { matches } from '../core/policy.ts';
import { ranNothing } from '../core/tooling.ts';
import type { Commands } from '../workflow/ports.ts';
import { callFor, requireContainer } from './container.ts';
import { cleanEnv, execute } from './process.ts';

/** Si alguna de esas rutas tiene archivos. Solo mira desde la carpeta fija donde empieza cada una. */
async function hasFiles(cwd: string, paths: readonly string[]): Promise<boolean> {
  for (const path of paths.filter((entry) => !entry.startsWith('!'))) {
    const folder = path.slice(0, path.slice(0, path.indexOf('*') + 1 || undefined).lastIndexOf('/') + 1);
    const names = await readdir(join(cwd, folder), { recursive: true }).catch(() => []);
    if (names.some((name) => matches(`${folder}${name.replaceAll('\\', '/')}`, paths) && /\.\w+$/.test(name))) return true;
  }
  return false;
}

async function run(command: string, cwd: string, env: NodeJS.ProcessEnv, contained: Pick<Config, 'isolation' | 'env'>, { timeoutMs, network }: { readonly timeoutMs: number; readonly network: boolean }): ReturnType<Commands['run']> {
  const call = await callFor(command, contained.isolation, { cwd, env, named: contained.env, network });
  const result = await execute(call.file, call.args, { cwd, shell: call.shell, timeoutMs, env: call.env }).finally(call.stop);
  // Si Docker se cerró en medio del trabajo, no es un fallo del cambio: se corta y después sigue donde iba.
  if (result.code !== 0) await requireContainer(contained.isolation);
  // 125 lo da Docker cuando no pudo abrir el contenedor.
  if (contained.isolation !== null && result.code === 125) throw new Error(`Docker no pudo correr «${command}»: ${result.stderr.trim()}`);
  return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}`.trim() };
}

export const shellCommands = (minutes: number, env: NodeJS.ProcessEnv, contained: Pick<Config, 'isolation' | 'env'> = { isolation: null, env: [] }): Commands => ({
  async run(command, cwd, { timeoutMs = minutes * 60_000, network = false, paths } = {}) {
    if (paths !== undefined && !(await hasFiles(cwd, paths))) return { ok: true, output: '' };
    const result = await run(command, cwd, env, contained, { timeoutMs, network });
    return { ...result, ok: result.ok || (paths !== undefined && ranNothing(result.output)) };
  },
});

/** Los controles de un proyecto: sin las claves de este computador y, si el proyecto lo pide, sin acceso a él. */
export const projectCommands = (config: Pick<Config, 'isolation' | 'env'>, minutes: number): Commands => shellCommands(minutes, cleanEnv(config.env), config);
