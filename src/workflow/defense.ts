import type { Ticket } from '../core/artifacts.ts';
import { changedLines } from '../core/diff.ts';
import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { breachText, defenseText, trimOutput } from '../core/prompt.ts';
import type { Breach, Defense } from '../core/security.ts';
import { qualityProblem } from './acceptance.ts';
import { outsideProblem, setup } from './gates.ts';
import { ranNothing, testNames } from '../core/tooling.ts';
import type { Dependencies, Workspace } from './ports.ts';

interface Versions {
  /** El código con el hueco. */
  readonly candidate: string;
  /** El commit de las pruebas de aceptación, donde se suman las nuevas. */
  readonly tests: string;
}

export interface Defended {
  readonly tests: string;
  readonly detail: string;
  readonly proven: readonly Breach[];
  /** Sospechas sin confirmar ni descartar. */
  readonly unproven: readonly Breach[];
}
type Refuted = Output<'defend'>['refuted'];
const remaining = (breaches: readonly Breach[], refuted: Refuted): Breach[] => breaches.filter(({ id }) => !refuted.some(({ breach }) => breach === id));

/**
 * El equipo azul convierte cada ataque logrado en una prueba y explica la defensa. No corrige el código.
 * Si no lo consigue, el constructor recibe el ataque tal cual y el equipo rojo lo repetirá de todas formas.
 */
export async function defend(ticket: Ticket, breaches: readonly Breach[], { candidate, tests }: Versions, workspace: Workspace, deps: Dependencies, suspected = false): Promise<Defended> {
  deps.log(`Equipo azul: ${suspected ? 'comprueba con pruebas' : 'convierte en pruebas'} ${breaches.length} hueco(s) y propone la defensa`);
  const cwd = await workspace.open(candidate);
  const folders = deps.config.acceptance.paths;
  let commit = candidate;
  const reject = async ({ defenses, refuted }: Output<'defend'>): Promise<string | null> => {
    if (!suspected && refuted.length > 0) return 'Estos ataques ya funcionaron: no se pueden descartar';
    const open = remaining(breaches, refuted);
    const outside = await outsideProblem(workspace, cwd, folders);
    if (outside !== null) return outside;
    const changed = await workspace.changed(cwd);
    if (changed.length > 0) commit = await workspace.commit(cwd, `test(${ticket.id}): ataques que no deben repetirse`);
    return (await defenseProblem(defenses, open, refuted, cwd, workspace)) ?? testsProblem(ticket.id, deps.config.acceptance.separator, open, await workspace.diff(candidate, commit)) ?? (await proofProblem(ticket.id, open, commit, workspace, deps));
  };
  try {
    const { defenses, refuted } = await deps.agents.ask('defend', { ticket, breaches: [...breaches], folders, suspected, names: testNames(ticket.id, 'A1', deps.config.acceptance.separator) }, cwd, reject);
    const proven = remaining(breaches, refuted);
    if (proven.length === 0) return { tests, detail: '', proven, unproven: [] };
    return { proven, unproven: [], tests: await addTests(ticket.id, commit, { candidate, tests }, workspace, deps), detail: proven.map((breach) => defenseText(breach, defenses.find((item) => item.breach === breach.id))).join('\n\n') };
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    deps.log(`  el equipo azul no logró una prueba que sirva: ${error.message}`);
    // Una sospecha que nadie pudo comprobar no detiene el trabajo: la persona la lee al revisar.
    return suspected ? { tests, detail: '', proven: [], unproven: breaches } : { tests, detail: breaches.map(breachText).join('\n\n'), proven: breaches, unproven: [] };
  }
}

async function defenseProblem(defenses: readonly Defense[], breaches: readonly Breach[], refuted: Refuted, cwd: string, workspace: Workspace): Promise<string | null> {
  const missing = breaches.find(({ id }) => !defenses.some(({ breach }) => breach === id));
  if (missing !== undefined) return `Falta la defensa de ${missing.id}`;
  for (const file of [...defenses.flatMap(({ siblings }) => siblings), ...refuted.map(({ file: shown }) => shown)]) if (!(await workspace.exists(cwd, file))) return `${file} no existe`;
  return null;
}

function testsProblem(ticket: string, separator: string, breaches: readonly Breach[], diff: string): string | null {
  if (breaches.length === 0) return null;
  const lines = changedLines(diff);
  if (lines.some(({ added }) => !added)) return 'Cambiaste pruebas que ya existían. Escribe las tuyas en un archivo nuevo';
  const names = breaches.flatMap(({ id }) => [`${ticket}${separator}${id}`, `${ticket}${separator}${id.replace('A', 'U')}`]);
  const missing = names.find((name) => !lines.some(({ text }) => text.includes(`${name}${separator === '-' ? ':' : '_'}`)));
  return missing === undefined ? qualityProblem(diff) : `Falta la prueba ${missing}`;
}

/** Con el hueco abierto, la prueba del ataque debe fallar y la del uso normal debe pasar. Si no, no mide el hueco. */
async function proofProblem(ticket: string, breaches: readonly Breach[], commit: string, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  if (breaches.length === 0) return null;
  const { one, run, separator } = deps.config.acceptance;
  const cwd = await workspace.open(commit);
  await setup(cwd, deps);
  if (one === null) return (await deps.commands.run(run, cwd)).ok ? 'Tus pruebas pasan con el hueco todavía abierto' : null;
  for (const { id } of breaches) {
    const [attack, use] = [`${ticket}${separator}${id}`, `${ticket}${separator}${id.replace('A', 'U')}`];
    const broken = await deps.commands.run(one.replaceAll('{name}', attack), cwd);
    if (ranNothing(broken.output)) return `El comando no encontró ninguna prueba que se llame ${attack}`;
    if (broken.ok) return `${attack} pasa con el hueco todavía abierto: no repite el ataque`;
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
