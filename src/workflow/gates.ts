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
export async function runGates(cwd: string, deps: Dependencies, { acceptance: withAcceptance = true } = {}): Promise<Omit<Failure, 'commit'> | null> {
  await setup(cwd, deps);
  const { gates, lessons, acceptance } = deps.config;
  const all = [...gates, { name: 'reglas aprendidas', run: lessons.run }, ...(withAcceptance ? [{ name: 'aceptación', run: acceptance.run }] : [])];
  for (const gate of all) {
    deps.log(`  control: ${gate.name}`);
    const result = await deps.commands.run(gate.run, cwd);
    if (!result.ok) return { source: gate.name, detail: trimOutput(result.output) };
  }
  return null;
}

export async function requireAllowed(workspace: Workspace, cwd: string, allowed: readonly string[], who: string): Promise<string[]> {
  const changed = await workspace.changed(cwd);
  const outside = filesOutside(changed, allowed);
  if (outside.length > 0) throw new Stop(`${who} tocó archivos que no le corresponden: ${outside.join(', ')}`);
  return changed;
}
