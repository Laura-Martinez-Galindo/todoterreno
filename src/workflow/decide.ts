import type { Lesson } from '../core/artifacts.ts';
import type { PersonAction, State } from '../core/detector.ts';
import { screenAnswer } from '../core/screens.ts';
import { runGates, withWorkspace } from './gates.ts';
import { createSpec, find, specOf } from './planning.ts';
import type { Dependencies } from './ports.ts';

/** La respuesta de una persona. `correction` siempre explica qué cambiar. */
export type Answer = { readonly accept: true; readonly choice?: string } | { readonly accept: false; readonly correction: string };

/** Aplica una decisión humana. Es el único lugar que aprueba, elige o integra. */
export async function decide(state: State, { kind, id }: PersonAction, answer: Answer, deps: Dependencies): Promise<void> {
  switch (kind) {
    case 'choose': return choose(state, id, answer, deps);
    case 'review-contracts': return reviewContracts(state, id, answer, deps);
    case 'approve-spec': return approveSpec(state, id, answer, deps);
    case 'approve-ticket': return approveTicket(state, id, answer, deps);
    case 'choose-screen': return chooseScreen(state, id, answer, deps);
    case 'review-ticket': return reviewTicket(state, id, answer, deps);
    case 'review-lesson': return reviewLesson(state, id, answer, deps);
  }
}

const decisionOf = (state: State, id: string) => find(state.decisions, ({ decision }) => decision.id === id, id).decision;

async function choose(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const decision = decisionOf(state, id);
  const choice = answer.accept ? answer.choice : answer.correction;
  if (choice === undefined || choice.trim() === '') throw new Error('Falta la elección.');
  await store.saveDecision({ ...decision, choice });
  if (decision.question.kind !== 'architecture') return;
  // Una decisión de arquitectura nueva puede cambiar los tickets que aún no se integran: se aprueban otra vez.
  const affected = state.tickets.filter(({ ticket, merged }) => ticket.spec === decision.spec && !merged && !ticket.decisions.includes(id));
  for (const { ticket } of affected) {
    await store.revoke(ticket.id);
    await store.saveTicket({ ...ticket, decisions: [...ticket.decisions, id] });
  }
}

async function reviewContracts(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const decision = decisionOf(state, id);
  if (!answer.accept) {
    await deps.store.saveDecision({ ...decision, contracts: null, correction: answer.correction });
    return;
  }
  const problem = await integrate(decision.contracts?.commit ?? '', deps);
  if (problem !== null) await deps.store.saveDecision({ ...decision, contracts: null, correction: problem });
}

async function approveSpec(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const spec = specOf(state, id);
  if (answer.accept) return deps.store.approve(spec);
  // Corregir una spec dice que el planificador falló: queda anotado para mejorar sus instrucciones.
  await deps.store.saveSignal({ id: await deps.store.nextId('N'), step: 'spec', correction: answer.correction, delivery: JSON.stringify(spec, null, 1), result: null });
  await createSpec(`${spec.request}\n\nCorrección de la persona: ${answer.correction}`, spec, deps);
}

async function approveTicket(state: State, id: string, answer: Answer, { store, repository }: Dependencies): Promise<void> {
  const { ticket, run } = find(state.tickets, (entry) => entry.ticket.id === id, id);
  if (answer.accept) return store.approve(ticket);
  const base = await repository.head();
  const failures = run?.failures ?? [];
  await store.saveRun({
    ticket: id, base, status: 'stopped', reason: `La persona pidió corregir el ticket: ${answer.correction}`,
    commit: null, contractRequest: null, failures, deliveries: [], reports: [], unnoticed: [], attacks: [], breaches: [], sensitive: [], notices: [],
  });
}

async function chooseScreen(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const screens = find(state.screens, (entry) => entry.id === id, id);
  const reply = screenAnswer(answer.accept ? (answer.choice ?? '') : answer.correction);
  if ('correction' in reply && reply.correction === '') throw new Error('Falta la elección.');
  await store.saveScreens({ ...screens, ...reply });
}

async function reviewTicket(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const { run } = find(state.tickets, ({ ticket }) => ticket.id === id, id);
  if (run?.commit == null) throw new Error(`${id} no tiene un cambio para revisar.`);
  if (!answer.accept) {
    await deps.repository.keep(`${id}/bad-${run.failures.length}`, run.commit);
    const failure = { source: 'persona', detail: answer.correction, commit: run.commit };
    await deps.store.saveRun({ ...run, status: 'stopped', commit: null, reason: `La persona rechazó el cambio: ${answer.correction}`, failures: [...run.failures, failure] });
    return;
  }
  const problem = await integrate(run.commit, deps);
  if (problem !== null) await deps.store.saveRun({ ...run, status: 'stopped', commit: null, reason: problem });
}

async function reviewLesson(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const { lesson } = find(state.lessons, (entry) => entry.lesson.id === id, id);
  const discard = (reason: string): Promise<void> => deps.store.saveLesson({ ...lesson, discarded: reason } satisfies Lesson);
  if (!answer.accept) return discard(answer.correction);
  const problem = await integrate(lesson.commit ?? '', deps);
  if (problem !== null) await discard(problem);
}

/** Si la rama principal avanzó desde que se probó el cambio, se prueba la unión antes de aceptarla. */
async function integrate(commit: string, deps: Dependencies): Promise<string | null> {
  const { repository } = deps;
  const head = await repository.head();
  return withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(head);
    const merged = await workspace.combine(cwd, head, commit).catch(() => null);
    if (merged === null) return 'Choca con otro cambio que ya se integró';
    if (merged !== commit) {
      const failure = await runGates(cwd, deps);
      if (failure !== null) return `Al unirlo con lo ya integrado falla «${failure.source}»:\n${failure.detail}`;
    }
    await repository.advance(merged);
    return null;
  });
}
