import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { z } from 'zod';
import { projectCommands } from '../adapters/commands.ts';
import { git } from '../adapters/git.ts';
import { configSchema } from '../core/config.ts';
import { trimOutput } from '../core/prompt.ts';

/**
 * Corre los controles visibles cuando el constructor cree que terminó. Si uno falla, lo corrige en la misma sesión,
 * con el código que ya leyó, en lugar de gastar otro intento. Las pruebas de aceptación no están aquí: no las puede ver.
 */
export const planSchema = z.strictObject({ gates: z.array(z.strictObject({ name: z.string(), run: z.string(), paths: z.array(z.string()).optional() })), env: z.array(z.string()), isolation: configSchema.shape.isolation, minutes: z.number() });
const eventSchema = z.object({ cwd: z.string(), stop_hook_active: z.boolean().default(false) });

/** Lo que falla, o null. Deja la carpeta como estaba: lo que genere un control no es trabajo del constructor. */
export async function selfCheck(cwd: string, { gates, env, isolation, minutes }: z.infer<typeof planSchema>): Promise<string | null> {
  const untracked = async (): Promise<string[]> => (await git(cwd, 'ls-files', '--others', '--exclude-standard', '-z')).split('\0').filter((name) => name !== '');
  const before = new Set(await untracked());
  const commands = projectCommands({ env, isolation }, minutes);
  try {
    for (const { name, run, paths } of gates) {
      const { ok, output } = await commands.run(run, cwd, { paths });
      if (!ok) return `El control «${name}» falla con tu cambio. Corrige la causa y vuelve a entregar:\n${trimOutput(output)}`;
    }
    return null;
  } finally {
    const made = (await untracked()).filter((name) => !before.has(name));
    if (made.length > 0) await git(cwd, 'clean', '-fq', '--', ...made);
  }
}

/** La nota queda en la carpeta interna de Git: ni ensucia el cambio ni la puede leer el agente. */
const notePath = async (cwd: string): Promise<string> => join((await git(cwd, 'rev-parse', '--absolute-git-dir')).trim(), 'autocontrol');

/** Qué pasó con el autocontrol de esa carpeta, para el registro. Borra la nota al leerla. */
export async function selfCheckNote(cwd: string): Promise<string> {
  const path = await notePath(cwd);
  const note = await readFile(path, 'utf8').catch(() => 'no corrió antes de entregar');
  await rm(path, { force: true });
  return note;
}

if (import.meta.main) {
  const event = eventSchema.parse(JSON.parse(await text(process.stdin)));
  // Una sola vuelta: si vuelve a fallar, el programa lo comprueba después y gasta un intento.
  const problem = event.stop_hook_active ? null : await selfCheck(event.cwd, planSchema.parse(JSON.parse(process.argv[2] ?? '')));
  if (!event.stop_hook_active) await writeFile(await notePath(event.cwd), problem === null ? 'pasó antes de entregar' : `devolvió el trabajo en la misma sesión: ${problem.split('\n')[0] ?? ''}`);
  if (problem !== null) {
    console.error(problem);
    process.exitCode = 2;
  }
}
