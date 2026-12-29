import type { Config } from '../core/config.ts';
import type { Commands } from '../workflow/ports.ts';
import { callFor } from './container.ts';
import { cleanEnv, execute } from './process.ts';

export const shellCommands = (minutes: number, env: NodeJS.ProcessEnv, contained: Pick<Config, 'isolation' | 'env'> = { isolation: null, env: [] }): Commands => ({
  async run(command, cwd, { timeoutMs = minutes * 60_000, network = false } = {}) {
    const call = await callFor(command, contained.isolation, { cwd, env, named: contained.env, network });
    const result = await execute(call.file, call.args, { cwd, shell: call.shell, timeoutMs, env: call.env });
    if (result.code !== 0) await call.stop();
    // 125 lo da Docker cuando ni siquiera pudo abrir el contenedor: no es un fallo del cambio.
    if (contained.isolation !== null && result.code === 125) throw new Error(`Docker no pudo correr «${command}»: ${result.stderr.trim()}`);
    return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}`.trim() };
  },
});

/** Los controles de un proyecto: sin las claves de este computador y, si el proyecto lo pide, sin acceso a él. */
export const projectCommands = (config: Pick<Config, 'isolation' | 'env'>, minutes: number): Commands => shellCommands(minutes, cleanEnv(config.env), config);
