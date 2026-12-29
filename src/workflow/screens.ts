import type { State } from '../core/state.ts';
import { PROPOSALS, type Screens } from '../core/screens.ts';
import { tells } from '../core/style.ts';
import { outsideProblem, withWorkspace } from './gates.ts';
import { decisionsOf, find } from './planning.ts';
import type { Dependencies, ScreenPage } from './ports.ts';

/** Tres pantallas para escoger, antes de escribir pruebas o código. Cambiar un dibujo es barato; cambiar una pantalla construida, no. */
export async function proposeScreens(state: State, id: string, deps: Dependencies): Promise<void> {
  const { ticket } = find(state.tickets, (entry) => entry.ticket.id === id, id);
  const previous = state.screens.find((entry) => entry.id === id);
  const decisions = decisionsOf(state, ticket.spec).filter((decision) => ticket.decisions.includes(decision.id));
  const folders = [`${PROPOSALS}/**`];
  deps.log(`Constructor: propone tres pantallas para ${id}`);
  await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    const input = { ticket, decisions, correction: previous?.correction ?? null, folders, style: await deps.store.style() };
    let returned = false;
    let pages: readonly ScreenPage[] = [];
    const draft = await deps.agents.ask('screens', input, cwd, async ({ options }) => {
      const outside = await outsideProblem(workspace, cwd, folders);
      if (outside !== null) return outside;
      for (const { file } of options) if (!(await workspace.exists(cwd, `${PROPOSALS}/${file}`))) return `Falta ${PROPOSALS}/${file}`;
      const result = await deps.preview(id, `${cwd}/${PROPOSALS}`, options.map(({ file }) => file));
      if ('problem' in result) return result.problem;
      ({ pages } = result);
      const signs = pages.flatMap(({ file, html }) => tells(html).map((sign) => `${file}: ${sign}`));
      if (signs.length > 0 && !returned) {
        // Una de estas señales puede ser a propósito, así que solo se devuelve una vez.
        returned = true;
        return `Parece una plantilla. Cambia esto, salvo que lo pida el estilo del proyecto: ${signs.join('; ')}`;
      }
      return null;
    });
    await deps.store.saveScreens({ ...draft, id, choice: null, note: '', correction: null } satisfies Screens, pages);
  });
}
