import type { Ticket } from '../core/artifacts.ts';
import { changedLines } from '../core/diff.ts';
import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { breachText, defenseText, trimOutput } from '../core/prompt.ts';
import type { Breach, Defense } from '../core/security.ts';
import { qualityProblem } from './acceptance.ts';
import { outsideProblem, setup } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';

interface Versions {
  /** El código con el hueco. */
  readonly candidate: string;
  /** El commit de las pruebas de aceptación, donde se suman las nuevas. */
  readonly tests: string;
}

/**
 * El equipo azul convierte cada ataque logrado en una prueba y explica la defensa. No corrige el código.
 * Si no lo consigue, el constructor recibe el ataque tal cual y el equipo rojo lo repetirá de todas formas.
 */
export async function defend(ticket: Ticket, breaches: readonly Breach[], { candidate, tests }: Versions, workspace: Workspace, deps: Dependencies): Promise<{ tests: string; detail: string }> {
  deps.log(`Equipo azul: convierte ${breaches.length} ataque(s) en pruebas y propone la defensa`);
  const cwd = await workspace.open(candidate);
  const folders = deps.config.acceptance.paths;
  let commit = candidate;
  const reject = async ({ defenses }: Output<'defend'>): Promise<string | null> => {
    const outside = await outsideProblem(workspace, cwd, folders);
    if (outside !== null) return outside;
    const changed = await workspace.changed(cwd);
    if (changed.length > 0) commit = await workspace.commit(cwd, `test(${ticket.id}): ataques que no deben repetirse`);
    return (await defenseProblem(defenses, breaches, cwd, workspace)) ?? testsProblem(ticket.id, breaches, await workspace.diff(candidate, commit)) ?? (await proofProblem(ticket.id, breaches, commit, workspace, deps));
  };
  try {
    const { defenses } = await deps.agents.ask('defend', { ticket, breaches: [...breaches], folders }, cwd, reject);
    return { tests: await addTests(ticket.id, commit, { candidate, tests }, workspace, deps), detail: breaches.map((breach) => defenseText(breach, defenses.find((item) => item.breach === breach.id))).join('\n\n') };
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    deps.log(`  el equipo azul no logró una prueba que sirva: ${error.message}`);
    return { tests, detail: breaches.map(breachText).join('\n\n') };
  }
}

async function defenseProblem(defenses: readonly Defense[], breaches: readonly Breach[], cwd: string, workspace: Workspace): Promise<string | null> {
  const missing = breaches.find(({ id }) => !defenses.some(({ breach }) => breach === id));
  if (missing !== undefined) return `Falta la defensa de ${missing.id}`;
  for (const file of defenses.flatMap(({ siblings }) => siblings)) if (!(await workspace.exists(cwd, file))) return `${file} no existe`;
  return null;
}

function testsProblem(ticket: string, breaches: readonly Breach[], diff: string): string | null {
  const lines = changedLines(diff);
  if (lines.some(({ added }) => !added)) return 'Cambiaste pruebas que ya existían. Escribe las tuyas en un archivo nuevo';
  const names = breaches.flatMap(({ id }) => [`${ticket}-${id}`, `${ticket}-${id.replace('A', 'U')}`]);
  const missing = names.find((name) => !lines.some(({ text }) => text.includes(`${name}:`)));
  return missing === undefined ? qualityProblem(diff) : `Falta la prueba ${missing}`;
}

/** Con el hueco abierto, la prueba del ataque debe fallar y la del uso normal debe pasar. Si no, no mide el hueco. */
async function proofProblem(ticket: string, breaches: readonly Breach[], commit: string, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  const { one, run } = deps.config.acceptance;
  const cwd = await workspace.open(commit);
  await setup(cwd, deps);
  if (one === null) return (await deps.commands.run(run, cwd)).ok ? 'Tus pruebas pasan con el hueco todavía abierto' : null;
  for (const { id } of breaches) {
    const [attack, use] = [`${ticket}-${id}`, `${ticket}-${id.replace('A', 'U')}`];
    if ((await deps.commands.run(one.replaceAll('{name}', attack), cwd)).ok) return `${attack} pasa con el hueco todavía abierto: no repite el ataque`;
    const normal = await deps.commands.run(one.replaceAll('{name}', use), cwd);
    if (!normal.ok) return `${use} debe pasar hoy, porque es el uso normal, pero falla:\n${trimOutput(normal.output)}`;
  }
  return null;
}

/** Lleva solo las pruebas nuevas, sin el código con el hueco. */
async function addTests(ticket: string, commit: string, { candidate, tests }: Versions, workspace: Workspace, deps: Dependencies): Promise<string> {
  const cwd = await workspace.open(tests);
  await workspace.bring(cwd, commit, await deps.repository.changedBetween(candidate, commit));
  await workspace.changed(cwd);
  return workspace.commit(cwd, `test(${ticket}): ataques que no deben repetirse`);
}
