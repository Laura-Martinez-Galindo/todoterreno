import type { Report } from '../core/artifacts.ts';
import type { State } from '../core/state.ts';
import { type Whole, wholeIds, wholeNotes, wholeText } from '../core/whole.ts';
import { Stop, setup, withWorkspace } from './gates.ts';
import { saveFound } from './inbox.ts';
import { decisionsOf, specOf } from './planning.ts';
import type { Dependencies } from './ports.ts';
import { inspectApp } from './review.ts';

/** QA usa todas las partes juntas, ya unidas. Lo que no cumpla llega a la persona como trabajo por decidir. */
export async function checkWhole(state: State, id: string, deps: Dependencies): Promise<void> {
  const tickets = state.tickets.filter(({ ticket }) => ticket.spec === id).map(({ ticket }) => ticket);
  const commit = await deps.repository.head();
  const result = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(commit);
    return look(state, id, tickets.map((ticket) => `${ticket.id}: ${ticket.title}`), cwd, deps);
  });
  const whole: Whole = { id, tickets: tickets.map((ticket) => ticket.id), commit, report: null, problem: null, ...result };
  // Primero los pendientes: si algo se corta en medio, se comprueba otra vez en lugar de perderlos.
  await saveFound(wholeNotes(whole).map((item) => ({ ...item, from: 'whole', ticket: null })), deps);
  await deps.store.saveWhole(whole);
  deps.log(wholeText(whole));
}

async function look(state: State, id: string, tickets: string[], cwd: string, deps: Dependencies): Promise<{ report: Report } | { problem: string }> {
  const spec = specOf(state, id);
  try {
    await setup(cwd, deps);
  } catch (error) {
    if (error instanceof Stop) return { problem: error.message };
    throw error;
  }
  deps.log('QA comprueba la idea completa con todo unido');
  const result = await inspectApp(cwd, id, wholeIds(spec), deps, (app, reject) => deps.agents.ask('whole', { spec, tickets, decisions: decisionsOf(state, id), app: app?.url ?? null }, cwd, reject, app?.browser));
  return 'problem' in result ? result : { report: result };
}
