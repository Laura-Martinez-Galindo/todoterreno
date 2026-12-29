import type { State } from '../core/state.ts';
import { isKnown, type Later, requestOf } from '../core/inbox.ts';
import type { Answer } from './decide.ts';
import { createSpec, find } from './planning.ts';
import type { Dependencies, Store } from './ports.ts';

interface Found extends Later {
  readonly from: string;
  readonly ticket: string | null;
}

/** Escucha lo que entrega cualquier agente y recoge lo que dejó para después. Así ningún paso tiene que acordarse. */
export function collecting(deps: Dependencies): { readonly deps: Dependencies; readonly flush: () => Promise<void> } {
  const found: Found[] = [];
  const agents: Dependencies['agents'] = {
    spentUsd: () => deps.agents.spentUsd(),
    ask: async (step, input, cwd, reject, browser) => {
      const output = await deps.agents.ask(step, input, cwd, reject, browser);
      const ticket = 'ticket' in input ? input.ticket.id : null;
      if ('later' in output) found.push(...output.later.map((item) => ({ ...item, from: step, ticket })));
      return output;
    },
  };
  return { deps: { ...deps, agents }, flush: () => saveFound(found.splice(0), deps) };
}

/** Guarda en la bandeja lo que todavía no se sabía. */
export async function saveFound(found: readonly Found[], { store, config, log }: Dependencies): Promise<void> {
  if (found.length === 0) return;
  const known = [...(await store.state(config)).notes];
  for (const item of found) {
    if (isKnown(item, known)) continue;
    const note = { ...item, id: await store.nextId('P'), status: 'open' as const, spec: null, reason: null };
    await store.saveNote(note);
    known.push(note);
    log(`Bandeja: ${note.id}, ${note.title}`);
  }
}

/** Lo que la persona quiere recordar sin empezar todavía. No gasta. */
export async function jot(title: string, store: Pick<Store, 'nextId' | 'saveNote'>): Promise<string> {
  const id = await store.nextId('P');
  const clean = title.trim();
  await store.saveNote({ id, from: 'persona', ticket: null, title: clean.length > 100 ? `${clean.slice(0, 99)}…` : clean, why: clean.slice(0, 2000), file: null, status: 'open', spec: null, reason: null });
  return id;
}

/** Aceptar solo pide la especificación: construirla pasa por las mismas aprobaciones que cualquier idea. */
export async function answerNote(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const note = find(state.notes, (entry) => entry.id === id, id);
  if (!answer.accept) return deps.store.saveNote({ ...note, status: 'discarded', reason: answer.correction });
  const spec = await createSpec(requestOf(note, answer.choice ?? ''), null, deps);
  await deps.store.saveNote({ ...note, status: 'planned', spec: spec.id });
}
