import type { Failure } from '../core/artifacts.ts';
import { filesOutside } from '../core/policy.ts';
import { trimOutput } from '../core/prompt.ts';
import type { Dependencies, Workspace } from './ports.ts';

/** Detiene el trabajo de forma prevista. El motivo llega al planificador. */
export class Stop extends Error {}

export async function withWorkspace<T>(deps: Dependencies, work: (workspace: Workspace) => Promise<T>): Promise<T> {
  const workspace = await deps.workspace();
  try {
    return await work(workspace);
  } finally {
    await workspace.close();
  }
}

export async function setup(cwd: string, { commands, config }: Dependencies): Promise<void> {
  if (config.setup === null) return;
  const result = await commands.run(config.setup, cwd);
  if (!result.ok) throw new Stop(`No se pudo preparar el proyecto:\n${trimOutput(result.output)}`);
}

/** Corre los controles en orden y se detiene en el primero que falla. */
export async function runGates(cwd: string, deps: Dependencies, { acceptance: withAcceptance = true, prepared = false } = {}): Promise<Omit<Failure, 'commit'> | null> {
  if (!prepared) await setup(cwd, deps);
  const { gates, lessons, acceptance } = deps.config;
  const all = [...gates, { name: 'reglas aprendidas', run: lessons.run }, ...(withAcceptance ? [{ name: 'aceptación', run: acceptance.run }] : [])];
  for (const gate of all) {
    deps.log(`  control: ${gate.name}`);
    const result = await deps.commands.run(gate.run, cwd);
    if (!result.ok) return { source: gate.name, detail: trimOutput(result.output) };
  }
  return null;
}

/** Lo que el agente escribió fuera de sus carpetas se deshace y se le devuelve el motivo, para que lo ponga donde va. */
export async function outsideProblem(workspace: Workspace, cwd: string, allowed: readonly string[]): Promise<string | null> {
  const outside = filesOutside(await workspace.changed(cwd), allowed);
  if (outside.length === 0) return null;
  await workspace.discard(cwd, outside);
  return `Escribiste en archivos que no te corresponden y se deshizo: ${outside.join(', ')}. Solo puedes escribir en: ${allowed.join(', ')}`;
}
