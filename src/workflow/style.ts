import { ask, correctionText } from '../core/corrections.ts';
import { type Restyle, restyleRequest } from '../core/looks.ts';
import { styleLeader } from '../core/outside.ts';
import type { State } from '../core/state.ts';
import { STYLE } from '../core/style.ts';
import type { Answer } from './decide.ts';
import { outsideProblem, withWorkspace } from './gates.ts';
import { integrate } from './integrate.ts';
import { propose } from './tastes.ts';
import { createSpec } from './planning.ts';
import type { Dependencies } from './ports.ts';

/** El estilo sale de la primera pantalla que escogió la persona: lo decidió viendo, no leyendo una descripción. */
export async function writeStyle(state: State, ticket: string, deps: Dependencies): Promise<void> {
  const file = deps.config.style;
  const screen = await deps.store.chosenScreen(ticket);
  if (file === null || screen === null) throw new Error('No hay una pantalla escogida de donde sacar el estilo.');
  deps.log('Diseñador: escribe el estilo del proyecto a partir de la pantalla que escogiste');
  await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    const { draft } = state.style;
    if (draft !== null && draft.fresh !== true) await workspace.resume(cwd, draft.commit, file);
    const written = async (): Promise<string> => ((await workspace.exists(cwd, file)) ? workspace.read(cwd, file) : '');
    const start = await written();
    const input = { charter: await deps.store.charter('style'), screen, correction: correctionText(draft?.correction ?? null, draft?.asked), folders: [file] };
    const { summary } = await deps.agents.ask('style', input, cwd, async () => {
      const outside = await outsideProblem(workspace, cwd, [file]);
      if (outside !== null) return outside;
      const text = await written();
      if (text === start) return start === '' ? `${file}: no existe` : `${file} quedó igual que antes: escribe el estilo de \`screen\` con lo que pidió la persona`;
      const problem = text === '' ? 'no existe' : await deps.checkStyle(text);
      return problem === null ? null : `${file}: ${problem}`;
    });
    await deps.placeFonts(`${cwd}/${file}`);
    await workspace.changed(cwd);
    const commit = await workspace.commit(cwd, 'feat(estilo): estilo del proyecto');
    await deps.repository.publish(STYLE, commit);
    await deps.store.saveStyle({ summary, ticket, commit, correction: null, asked: draft?.asked });
  });
}

/** La persona quiere que se vea distinto. La siguiente pantalla sin construir propone otros estilos; si no queda ninguna, es un trabajo nuevo. */
export async function restyle(reason: string, deps: Dependencies, picture?: string): Promise<void> {
  if (deps.config.style === null) throw new Error('Este proyecto no guarda su estilo. Agrega `"style": "DESIGN.md"` en factory.config.json y guárdalo en Git.');
  const state = await deps.store.state(deps.config);
  const wish: Restyle = { reason, ...(picture === undefined ? {} : { example: await deps.example.save(picture) }) };
  await deps.store.saveRestyle(wish);
  // Con una captura, el motivo habla de ella y solo no dice nada.
  if (picture === undefined) await propose({ about: 'pantallas', text: reason }, deps.store);
  // Las que se dibujaron en un cambio anterior ya no cuentan como nuevas.
  for (const screens of state.screens.filter((entry) => entry.restyle === true)) await deps.store.saveScreens({ ...screens, restyle: false });
  const { draft } = state.style;
  if (draft !== null) await deps.store.saveStyle({ ...draft, correction: `Parte de cero con la pantalla nueva. El anterior no gustó: ${reason}`, asked: [], fresh: true });
  const next = styleLeader({ ...state, style: { ...state.style, restyle: wish } }, () => true);
  if (next === null) await createSpec(restyleRequest(reason), null, deps);
  deps.log(next === null ? 'Lo que ya está construido se cambia con un trabajo nuevo: primero verás tres estilos.' : `Vas a ver tres estilos nuevos en la pantalla de ${next}.`);
}

export async function reviewStyle({ style: { draft } }: State, _: string, answer: Answer, deps: Dependencies): Promise<void> {
  if (draft === null) throw new Error('No hay un estilo para revisar.');
  if (!answer.accept) return deps.store.saveStyle({ ...draft, ...ask(answer.correction, draft.asked) });
  const correction = await integrate(draft.commit, deps);
  if (correction === null) await deps.store.saveRestyle(null);
  else await deps.store.saveStyle({ ...draft, correction });
}
