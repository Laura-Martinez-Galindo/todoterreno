import { findMissing, type Missing } from '../core/detector.ts';
import { PROJECT } from '../core/qualities.ts';
import type { AgentAction, State } from '../core/state.ts';
import { compareArchitecture, proposeQualities } from './architecture.ts';
import { writeContracts } from './contracts.ts';
import { collecting } from './inbox.ts';
import { learn } from './learn.ts';
import { createTickets, reachable, find, findOptions, integrateAnswers, replan } from './planning.ts';
import type { Dependencies } from './ports.ts';
import { openPull, writePipeline } from './release.ts';
import { writeStyle } from './style.ts';
import { proposeScreens } from './screens.ts';
import { runTicket } from './run-ticket.ts';
import { checkWhole } from './whole.ts';

/** Hace todo lo que no necesita a una persona, y se detiene al llegar a una decisión o al tope de gasto. */
export async function advance(given: Dependencies): Promise<Missing> {
  const { deps, flush } = collecting(given);
  const { store, config, agents, log } = deps;
  const done = new Set<string>();
  for (;;) {
    const state = await store.state(config);
    const missing = findMissing(state);
    const next = missing.agent[0];
    if (next === undefined) return missing;
    if (agents.spentUsd() >= config.limits.usdPerSession) {
      log(`Se alcanzó el tope de ${config.limits.usdPerSession} USD de esta sesión. Usa «seguir» para continuar.`);
      return missing;
    }
    // Si un paso terminó y sigue faltando lo mismo, repetirlo solo gastaría dinero.
    const key = JSON.stringify(next.action);
    if (done.has(key)) throw new Error(`Este paso no avanzó: ${next.text}`);
    done.add(key);
    log(`\n→ ${next.text}`);
    // Lo que vio un agente se guarda aunque su paso no termine.
    await perform(state, next.action, deps).finally(flush);
  }
}

const perform = (state: State, action: AgentAction, deps: Dependencies): Promise<void> =>
  'ticket' in action ? performOnTicket(state, action, deps) : 'spec' in action || 'decision' in action ? performOnSpec(state, action, deps) : WHOLE[action.kind](state, deps);

/** Pasos que son del proyecto y no de un pedido. */
const WHOLE = { pipeline: writePipeline, qualities: proposeQualities, architecture: compareArchitecture } as const;

async function performOnSpec(state: State, action: Extract<AgentAction, { spec: string } | { decision: string }>, deps: Dependencies): Promise<void> {
  switch (action.kind) {
    case 'options': return findOptions(state, action.spec, action.question, deps);
    case 'integrate': return integrateAnswers(state, action.spec, deps);
    case 'contracts': return writeContracts(state, action.decision, deps);
    case 'whole': return checkWhole(state, action.spec, deps);
    case 'tickets': return createTickets(state, action.spec, action.requirements, deps);
  }
}

async function performOnTicket(state: State, action: Extract<AgentAction, { ticket: string }>, deps: Dependencies): Promise<void> {
  switch (action.kind) {
    case 'replan': return replan(state, action.ticket, deps);
    case 'screens': return proposeScreens(state, action.ticket, deps);
    case 'style': return writeStyle(state, action.ticket, deps);
    case 'lesson': return learn(state, action.ticket, action.failure, deps);
    case 'run': {
      const { ticket, run } = find(state.tickets, (entry) => entry.ticket.id === action.ticket, action.ticket);
      const decisions = reachable(state, ticket.spec).filter(({ id, spec }) => spec === PROJECT || ticket.decisions.includes(id));
      const result = await runTicket(ticket, decisions, run, deps);
      await deps.store.saveRun(result);
      await openPull(ticket, result, deps);
    }
  }
}
