import { correctionText } from '../core/corrections.ts';
import { type Input, InvalidDelivery, type Output } from '../core/handoffs.ts';
import { critiqueText, defaultSigns, exampleText, fontList, lookFaults, lookHabits, sameLook } from '../core/looks.ts';
import { PROPOSALS, type Screens } from '../core/screens.ts';
import type { State } from '../core/state.ts';
import { tells } from '../core/style.ts';
import { outsideProblem, withWorkspace } from './gates.ts';
import { find, reachable } from './planning.ts';
import type { Dependencies, Previewed, Workspace } from './ports.ts';
import { findReferences } from './references.ts';

const BEFORE = `${PROPOSALS}/anteriores`;
type Draft = Output<'screens'>;
type Inspirations = NonNullable<Screens['looks']>;
type Brief = Omit<Input<'screens'>, 'looks'> & { readonly looks: Inspirations };
interface Opened extends Previewed {
  readonly draft: Draft;
}

/** Tres pantallas para escoger, antes de escribir pruebas o código. Cambiar un dibujo es barato; cambiar una pantalla construida, no. */
export async function proposeScreens(state: State, id: string, deps: Dependencies): Promise<void> {
  const { looks, ...rest } = await brief(state, id, deps);
  const again = corrected(state, id);
  deps.log(`Diseñador: dibuja tres pantallas para ${id}`);
  const { draft, pages } = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    for (const { file, html } of again === null ? [] : await deps.store.screenPages(again)) await workspace.place(cwd, `${BEFORE}/${file}`, html);
    return drawn(id, { ...rest, looks: [...(await shown(state, cwd, deps)), ...(await photographed(looks, cwd, deps))] }, cwd, workspace, deps);
  });
  const extra = { ...(rest.references.length === 0 ? {} : { references: rest.references }), ...(looks.length === 0 ? {} : { looks }), ...(state.style.restyle === null ? {} : { restyle: true }) };
  await deps.store.saveScreens({ ...draft, ...extra, id, choice: null, note: '', correction: null, asked: again?.asked } satisfies Screens, pages);
}

/** Las pantallas que la persona pidió corregir. Si pidió otro estilo, las anteriores ya no sirven de punto de partida. */
const corrected = ({ screens, style }: State, id: string): Screens | null =>
  screens.find((entry) => entry.id === id && entry.correction !== null && (style.restyle === null || entry.restyle === true)) ?? null;

async function brief(state: State, id: string, deps: Dependencies): Promise<Brief> {
  const { ticket } = find(state.tickets, (entry) => entry.ticket.id === id, id);
  const previous = state.screens.find((entry) => entry.id === id);
  const again = corrected(state, id);
  return {
    ticket,
    decisions: reachable(state, ticket.spec).filter((decision) => ticket.decisions.includes(decision.id)),
    charter: await deps.store.charter('screens'),
    correction: again === null ? null : `${correctionText(again.correction, again.asked) ?? ''}\n\nLas que ya vio están en ${BEFORE}.`,
    folders: [`${PROPOSALS}/**`],
    ...(await direction(state, ticket.newScreen ?? ticket.title, previous, deps)),
  };
}

/** Sin un estilo aprobado, o si la persona pidió otro, las tres propuestas también escogen cómo se ve la aplicación. */
async function direction({ style: { missing, restyle } }: State, screen: string, previous: Screens | undefined, deps: Dependencies): Promise<Pick<Brief, 'style' | 'fonts' | 'references' | 'rejected' | 'looks'>> {
  const current = await deps.store.style();
  if (!missing && restyle === null) return { style: current, fonts: [], references: [], looks: [], rejected: null };
  // Se buscan una sola vez, al escoger el estilo.
  const found = previous?.references === undefined ? await findReferences(screen, deps) : { facts: previous.references, looks: previous.looks ?? [] };
  return {
    style: null,
    fonts: fontList(),
    references: found.facts,
    looks: found.looks,
    rejected: restyle === null ? null : `Lo que dijo la persona: ${restyle.reason}\n\n${current ?? ''}`,
  };
}

/** El programa toma las fotos: el diseñador no tiene internet. */
async function photographed(looks: Inspirations, cwd: string, deps: Dependencies): Promise<string[]> {
  if (looks.length === 0) return [];
  const taken = await deps.snapshot(looks.map(({ url }) => url), `${cwd}/${PROPOSALS}/referencias`);
  return looks.flatMap(({ shows, take, avoid }, index) => (taken[index] == null ? [] : [`${PROPOSALS}/referencias/${taken[index]}: ${shows} Toma: ${take} No copies: ${avoid}`]));
}

async function shown({ style: { restyle } }: State, cwd: string, { example }: Dependencies): Promise<string[]> {
  if (restyle?.example === undefined) return [];
  const name = await example.place(`${cwd}/${PROPOSALS}/referencias`);
  return name === null ? [] : [exampleText(`${PROPOSALS}/referencias/${name}`, restyle.example)];
}

async function drawn(id: string, input: Input<'screens'>, cwd: string, workspace: Workspace, deps: Dependencies): Promise<Opened> {
  const folder = `${cwd}/${PROPOSALS}`;
  const opened: Opened[] = [];
  try {
    await deps.agents.ask('screens', input, cwd, async (draft) => {
      const missing = (await outsideProblem(workspace, cwd, input.folders)) ?? (await absent(draft, cwd, workspace)) ?? undressed(draft, input);
      if (missing !== null) return missing;
      const result = await deps.preview(id, folder, draft.options.map(({ file }) => file));
      if ('problem' in result) return result.problem;
      opened.push({ draft, ...result });
      // Se miran una vez: otra vuelta cuesta casi lo mismo y mejora poco.
      return opened.length === 1 ? await looked(result, input, cwd, deps) : null;
    });
  } catch (error) {
    // Si al corregir dañó algo, sirven las que ya se abrían bien.
    const { pages } = opened.at(-1) ?? { pages: [] };
    if (!(error instanceof InvalidDelivery) || pages.length === 0) throw error;
    deps.log('La corrección no abrió bien. Quedan las pantallas anteriores.');
    for (const { file, html } of pages) await workspace.place(cwd, `${PROPOSALS}/${file}`, html);
    await deps.preview(id, folder, pages.map(({ file }) => file));
  }
  const last = opened.at(-1);
  if (last === undefined) throw new Error(`No quedó ninguna pantalla para ${id}.`);
  return last;
}

async function absent({ options }: Draft, cwd: string, workspace: Workspace): Promise<string | null> {
  for (const { file } of options) if (!(await workspace.exists(cwd, `${PROPOSALS}/${file}`))) return `Falta ${PROPOSALS}/${file}`;
  return null;
}

const undressed = ({ options }: Draft, { fonts }: Input<'screens'>): string | null =>
  fonts.length > 0 && options.some(({ look }) => look === undefined) ? 'Todavía no hay un estilo: di en `look` cómo se ve cada opción y de qué parte del oficio sale' : null;

/** Lo que mide el programa y lo que ve otra sesión que no sabe quién las dibujó ni por qué. */
async function looked({ pages, pictures }: Previewed, { ticket, charter, style, correction, fonts }: Input<'screens'>, cwd: string, deps: Dependencies): Promise<string | null> {
  const choosing = fonts.length > 0;
  const signs = pages.flatMap(({ file, html, look }) => [...new Set([...lookFaults(look), ...lookHabits(look), ...(choosing ? defaultSigns(look) : []), ...tells(html)])].map((sign) => `- ${file}: ${sign}`));
  const same = choosing ? sameLook(pages.map(({ file, look }) => ({ name: file, ...look }))) : null;
  deps.log('Diseñador: otra sesión mira las pantallas ya abiertas');
  const need = `${ticket.title}. ${ticket.problem}\nPantalla: ${ticket.newScreen ?? ''}`;
  const seen = critiqueText(await deps.agents.ask('critique', { need, charter, style, correction, pictures: pictures.map((file) => `${PROPOSALS}/${file}`) }, cwd));
  const parts = [...(signs.length === 0 ? [] : [`Lo que midió el programa. Cámbialo, salvo que el estilo del proyecto o el oficio lo pida:\n${signs.join('\n')}`]), ...(same === null ? [] : [same]), ...(seen === null ? [] : [`Lo que vio alguien que solo miró las imágenes:\n${seen}`])];
  return parts.length === 0 ? null : `Las pantallas abren bien. Antes de mostrarlas, mira tus capturas en ${PROPOSALS}/capturas y corrige los archivos.\n\n${parts.join('\n\n')}`;
}
