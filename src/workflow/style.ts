import type { State } from '../core/state.ts';
import { STYLE } from '../core/style.ts';
import type { Answer } from './decide.ts';
import { outsideProblem, withWorkspace } from './gates.ts';
import { integrate } from './integrate.ts';
import type { Dependencies } from './ports.ts';

/** El estilo sale de la primera pantalla que escogió la persona: lo decidió viendo, no leyendo una descripción. */
export async function writeStyle(state: State, ticket: string, deps: Dependencies): Promise<void> {
  const file = deps.config.style;
  const screen = await deps.store.chosenScreen(ticket);
  if (file === null || screen === null) throw new Error('No hay una pantalla escogida de donde sacar el estilo.');
  deps.log('Constructor: escribe el estilo del proyecto a partir de la pantalla que escogiste');
  await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    const input = { charter: await deps.store.charter('style'), screen, correction: state.style.draft?.correction ?? null, folders: [file] };
    const { summary } = await deps.agents.ask('style', input, cwd, async () => {
      const outside = await outsideProblem(workspace, cwd, [file]);
      if (outside !== null) return outside;
      const problem = (await workspace.exists(cwd, file)) ? await deps.checkStyle(await workspace.read(cwd, file)) : 'no existe';
      return problem === null ? null : `${file}: ${problem}`;
    });
    await workspace.changed(cwd);
    const commit = await workspace.commit(cwd, 'feat(estilo): estilo del proyecto');
    await deps.repository.publish(STYLE, commit);
    await deps.store.saveStyle({ summary, ticket, commit, correction: null });
  });
}

export async function reviewStyle({ style: { draft } }: State, _: string, answer: Answer, deps: Dependencies): Promise<void> {
  if (draft === null) throw new Error('No hay un estilo para revisar.');
  const correction = answer.accept ? await integrate(draft.commit, deps) : answer.correction;
  if (correction !== null) await deps.store.saveStyle({ ...draft, correction });
}
