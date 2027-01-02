import { ask } from '../core/corrections.ts';
import type { Lesson } from '../core/lessons.ts';
import type { PersonAction, State } from '../core/state.ts';
import { ruleText } from '../core/foundation.ts';
import { keptTaste } from '../core/tastes.ts';
import { PROJECT } from '../core/qualities.ts';
import { screenAnswer } from '../core/screens.ts';
import { integrate } from './integrate.ts';
import { answerNote } from './inbox.ts';
import { ciProblem, publish, reviewPipeline, rollback } from './release.ts';
import { reviewStyle } from './style.ts';
import { correctTicket, createSpec, find, specOf } from './planning.ts';
import type { Dependencies } from './ports.ts';
import { reviewQualities, settleArchitecture } from './architecture.ts';

/** La respuesta de una persona. `correction` siempre explica qué cambiar. */
export type Answer = { readonly accept: true; readonly choice?: string } | { readonly accept: false; readonly correction: string };

type Decide = (state: State, id: string, answer: Answer, deps: Dependencies) => Promise<void>;

/** Aplica una decisión humana. Es el único lugar que aprueba, elige o integra. */
export function decide(state: State, { kind, id }: PersonAction, answer: Answer, deps: Dependencies): Promise<void> {
  const actions: Readonly<Record<PersonAction['kind'], Decide>> = {
    choose,
    'approve-qualities': reviewQualities,
    'keep-rule': keepRule,
    'keep-taste': keepTaste,
    'review-contracts': reviewContracts,
    'approve-spec': approveSpec,
    'approve-ticket': approveTicket,
    'choose-screen': chooseScreen,
    'review-ticket': reviewTicket,
    'review-lesson': reviewLesson,
    'plan-note': answerNote,
    unstick,
    'review-style': reviewStyle,
    'review-pipeline': reviewPipeline,
    publish,
    rollback,
  };
  return actions[kind](state, id, answer, deps);
}

const decisionOf = (state: State, id: string) => find(state.decisions, ({ decision }) => decision.id === id, id).decision;

async function choose(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const { store } = deps;
  const decision = decisionOf(state, id);
  const choice = answer.accept ? answer.choice : answer.correction;
  if (choice === undefined || choice.trim() === '') throw new Error('Falta la elección.');
  await store.saveDecision({ ...decision, choice });
  if (decision.spec === PROJECT) return settleArchitecture(state, { ...decision, choice }, deps);
  if (decision.question.kind !== 'architecture') return;
  // Una decisión de arquitectura nueva puede cambiar los tickets que aún no se integran: se aprueban otra vez.
  const affected = state.tickets.filter(({ ticket, merged }) => ticket.spec === decision.spec && !merged && !ticket.decisions.includes(id));
  for (const { ticket } of affected) {
    await store.revoke(ticket.id);
    await store.saveTicket({ ...ticket, decisions: [...ticket.decisions, id] });
  }
}

/** Con sus palabras la regla puede quedar más corta o más amplia que la respuesta. */
async function keepRule(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const decision = decisionOf(state, id);
  await store.saveDecision({ ...decision, rule: answer.accept ? (answer.choice ?? ruleText(decision)) : null });
}

async function keepTaste(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const taste = find(state.tastes, (entry) => entry.id === id, id);
  await store.saveTaste(answer.accept ? keptTaste(taste, answer.choice ?? 'aquí') : { ...taste, keep: 'no' });
}

async function reviewContracts(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const decision = decisionOf(state, id);
  const commit = decision.contracts?.commit ?? '';
  const again = { ...decision, contracts: null, ...(commit === '' ? {} : { corrects: commit }) };
  if (!answer.accept) return deps.store.saveDecision({ ...again, ...ask(answer.correction, decision.asked) });
  const problem = await integrate(commit, deps);
  if (problem !== null) await deps.store.saveDecision({ ...again, correction: problem });
}

async function approveSpec(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const spec = specOf(state, id);
  if (answer.accept) return deps.store.approve(spec);
  // Corregir una spec dice que el planificador falló: queda anotado para mejorar sus instrucciones.
  await deps.store.saveSignal({ id: await deps.store.nextId('N'), step: 'spec', correction: answer.correction, delivery: JSON.stringify(spec, null, 1), result: null });
  await createSpec(`${spec.request}\n\nCorrección de la persona: ${answer.correction}`, spec, deps);
}

async function approveTicket(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  if (answer.accept) return deps.store.approve(find(state.tickets, (entry) => entry.ticket.id === id, id).ticket);
  await correctTicket(state, id, `La persona pidió corregir el ticket: ${answer.correction}`, deps);
}

/** Lo que diga la persona llega al planificador junto con el motivo. */
async function unstick(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const { run } = find(state.tickets, ({ ticket }) => ticket.id === id, id);
  if (run === null) throw new Error(`${id} no está detenido.`);
  await store.saveRun({ ...run, stuck: false, round: 1, reason: answer.accept ? run.reason : `La persona dice: ${answer.correction}\nSe había detenido por esto: ${run.reason}` });
}

async function chooseScreen(state: State, id: string, answer: Answer, { store }: Dependencies): Promise<void> {
  const screens = find(state.screens, (entry) => entry.id === id, id);
  const reply = screenAnswer(answer.accept ? (answer.choice ?? '') : answer.correction);
  if ('correction' in reply && reply.correction === '') throw new Error('Falta la elección.');
  await store.saveScreens({ ...screens, ...('correction' in reply ? ask(reply.correction, screens.asked) : reply) });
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
  const problem = (await ciProblem(state, run.commit, deps)) ?? (await integrate(run.commit, deps));
  if (problem !== null) await deps.store.saveRun({ ...run, status: 'stopped', commit: null, reason: problem });
}

async function reviewLesson(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const { lesson } = find(state.lessons, (entry) => entry.lesson.id === id, id);
  const discard = (reason: string): Promise<void> => deps.store.saveLesson({ ...lesson, discarded: reason } satisfies Lesson);
  if (!answer.accept) return discard(answer.correction);
  const problem = await integrate(lesson.commit ?? '', deps);
  if (problem !== null) await discard(problem);
}
