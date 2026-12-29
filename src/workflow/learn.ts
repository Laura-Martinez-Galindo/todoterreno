import type { Failure, Run } from '../core/artifacts.ts';
import type { Lesson } from '../core/lessons.ts';
import { escaped } from '../core/detector.ts';
import type { State } from '../core/state.ts';
import { trimOutput } from '../core/prompt.ts';
import { outsideProblem, runGates, setup, withWorkspace } from './gates.ts';
import { find } from './planning.ts';
import type { Dependencies, Workspace } from './ports.ts';

const OTHERS = 3;

interface Trial {
  readonly id: string;
  readonly commit: string;
  readonly files: readonly string[];
}

/**
 * Convierte un fallo que solo vio QA o una persona en una prueba automática.
 * La regla debe detectar el fallo original, aceptar su corrección y no molestar en trabajos que no se usaron para escribirla.
 */
export async function learn(state: State, ticketId: string, index: number, deps: Dependencies): Promise<void> {
  const { run } = find(state.tickets, ({ ticket }) => ticket.id === ticketId, ticketId);
  const failure = run?.failures[index];
  if (failure === undefined || run?.commit == null) throw new Error(`${ticketId} no tiene ese fallo.`);
  const id = await deps.store.nextId('L');
  deps.log(`Autoaprendizaje: busca una prueba que evite repetir un fallo de ${ticketId}`);
  const createdAfter = state.tickets.filter(({ merged }) => merged).length;
  const base = { id, ticket: ticketId, failure: index, createdAfter };
  const lesson = await withWorkspace(deps, (workspace) => propose(state, base, failure, { ...run, commit: run.commit ?? '' }, workspace, deps));
  if (lesson.commit !== null) await deps.repository.publish(id, lesson.commit);
  await deps.store.saveLesson(lesson);
}

type Base = Pick<Lesson, 'id' | 'ticket' | 'failure' | 'createdAfter'>;

async function propose(state: State, base: Base, failure: Failure, run: Run & { commit: string }, workspace: Workspace, deps: Dependencies): Promise<Lesson> {
  const head = await deps.repository.head();
  const cwd = await workspace.open(head);
  let commit: string | null = null;
  const solution = trimOutput(await workspace.diff(failure.commit, run.commit), 30_000);
  let rejected: string | null = null;
  const folders = deps.config.lessons.paths;
  let title = 'Sin regla';
  let explanation = '';
  for (let attempt = 1; attempt <= deps.config.limits.attempts; attempt++) {
    const draft = await deps.agents.ask('lesson', { id: base.id, failure, solution, rejected, folders }, cwd, () => outsideProblem(workspace, cwd, folders));
    ({ title, explanation } = draft);
    if (!draft.automatable) return { ...base, title, explanation, commit: null, evidence: null, discarded: 'Ninguna prueba automática podría detectarlo' };
    const files = await workspace.changed(cwd);
    if (files.length > 0) commit = await workspace.commit(cwd, `test(${base.id}): ${title}`);
    if (commit === null) {
      rejected = 'No escribiste ningún archivo';
      continue;
    }
    const trial = { id: base.id, commit, files: await deps.repository.changedBetween(head, commit) };
    rejected = await problem(trial, failure, run, state, workspace, deps);
    if (rejected === null) {
      return { ...base, title, explanation, commit, discarded: null, evidence: await measure(trial, state, run, workspace, deps) };
    }
  }
  return { ...base, title, explanation, commit: null, evidence: null, discarded: `No superó las comprobaciones: ${rejected ?? ''}` };
}

async function problem(trial: Trial, failure: Failure, run: Run & { commit: string }, state: State, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  if ((await fires(trial, failure.commit, workspace, deps)) !== true) return `La regla no falla con el código que tenía el error, o su mensaje no incluye ${trial.id}`;
  for (const commit of [run.commit, ...otherRuns(state, run).map((other) => other.commit)]) {
    if ((await fires(trial, commit, workspace, deps)) !== false) return 'La regla también falla con código correcto';
  }
  const found = await runGates(await workspace.open(trial.commit), deps, { acceptance: false });
  return found === null ? null : `No pasa «${found.source}»:\n${found.detail}`;
}

const otherRuns = (state: State, run: Run): (Run & { commit: string })[] =>
  state.tickets
    .flatMap(({ run: other, merged }) => (merged && other !== null && other.commit !== null && other.ticket !== run.ticket ? [{ ...other, commit: other.commit }] : []))
    .slice(-OTHERS);

/** true: la regla se dispara. false: todo pasa. null: falla por otra cosa. */
async function fires({ id, commit, files }: Trial, target: string, workspace: Workspace, deps: Dependencies): Promise<boolean | null> {
  const cwd = await workspace.open(target);
  await workspace.bring(cwd, commit, files);
  await setup(cwd, deps);
  const result = await deps.commands.run(deps.config.lessons.run, cwd);
  if (result.ok) return false;
  return result.output.includes(id) ? true : null;
}

/** Generalizar no es requisito, pero la persona debe ver si la regla solo memorizó un caso. */
async function measure(trial: Trial, state: State, run: Run, workspace: Workspace, deps: Dependencies): Promise<Lesson['evidence']> {
  const similar = otherRuns(state, run).flatMap(({ failures }) => failures.filter(escaped)).slice(-OTHERS);
  let alsoDetects = 0;
  for (const { commit } of similar) if ((await fires(trial, commit, workspace, deps)) === true) alsoDetects++;
  return { quietOn: otherRuns(state, run).length, alsoDetects, similar: similar.length };
}

