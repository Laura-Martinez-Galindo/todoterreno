import type { Interface } from 'node:readline/promises';
import { documentPreview, type Document, type Equip } from './core/equip.ts';
import type { PersonAction, State } from './core/state.ts';
import type { Found, Told } from './core/prepare.ts';
import { SKIP } from './core/qualities.ts';
import { chosenText } from './core/present.ts';
import type { Answer } from './workflow/decide.ts';

/** Pregunta en la terminal. null: la persona lo dejó pendiente. */
export function askPerson(terminal: Interface, state: State, { kind, id }: PersonAction): Promise<Answer | null> {
  const asks: Partial<Record<PersonAction['kind'], () => Promise<Answer | null>>> = {
    choose: () => askChoice(terminal, state, id),
    'choose-screen': () => askScreen(terminal),
    'approve-qualities': async () => {
      const answer = await askApproval(terminal, id);
      return answer?.accept === false && answer.correction.toLowerCase().startsWith(SKIP) ? { accept: true, choice: SKIP } : answer;
    },
    'keep-rule': async () => ruleAnswer(await terminal.question('\n¿Vale para todo el proyecto? Escribe sí, no o la regla con tus palabras (Enter para dejarlo pendiente): ')),
    'keep-taste': async () => tasteAnswer(await terminal.question('\n¿Vale siempre? Escribe todos (en todos tus proyectos), aquí, no, o dilo con otras palabras (Enter para dejarlo pendiente): ')),
    'plan-note': () => askNote(terminal, id),
  };
  return (asks[kind] ?? (() => askApproval(terminal, id)))();
}

async function askChoice(terminal: Interface, state: State, id: string): Promise<Answer | null> {
  const reply = (await terminal.question('\nEscribe el número de la opción o tu propia respuesta (Enter para dejarlo pendiente): ')).trim();
  const decision = state.decisions.find((entry) => entry.decision.id === id)?.decision;
  return reply === '' || decision === undefined ? null : { accept: true, choice: chosenText(decision, reply) };
}

async function askScreen(terminal: Interface): Promise<Answer | null> {
  const reply = (await terminal.question('\nEscribe el número, solo o con un ajuste, o explica qué cambiar en todas (Enter para dejarlo pendiente): ')).trim();
  return reply === '' ? null : { accept: true, choice: reply };
}

function tasteAnswer(reply: string): Answer | null {
  const clean = reply.trim();
  if (clean === '') return null;
  return /^no$/i.test(clean) ? { accept: false, correction: '' } : { accept: true, choice: clean.replace(/^todos$/i, 'todos').replace(/^aqu[ií]$/i, 'aquí') };
}

function ruleAnswer(reply: string): Answer | null {
  const clean = reply.trim();
  if (clean === '') return null;
  if (/^no$/i.test(clean)) return { accept: false, correction: '' };
  return /^s[ií]$/i.test(clean) ? { accept: true } : { accept: true, choice: clean };
}

export async function askApproval(terminal: Interface, id: string): Promise<{ accept: true } | { accept: false; correction: string } | null> {
  const reply = (await terminal.question(`\nEscribe ${id} para aceptar, o explica qué corregir (Enter para dejarlo pendiente): `)).trim();
  if (reply === '') return null;
  return reply.toUpperCase() === id ? { accept: true } : { accept: false, correction: reply };
}

async function askNote(terminal: Interface, id: string): Promise<Answer | null> {
  return noteAnswer(await terminal.question(`\nEscribe ${id} para planearlo, con un ajuste si quieres, o por qué no se hace (Enter para dejarlo pendiente): `), id);
}

export function noteAnswer(reply: string, id: string): Answer | null {
  const clean = reply.trim();
  if (clean === '') return null;
  const [first = ''] = clean.split(/[\s,:]/);
  return first.toUpperCase() === id ? { accept: true, choice: clean.slice(first.length).replace(/^[\s,:]+/, '') } : { accept: false, correction: clean };
}

/** Lo que el código no dice. Enter deja una respuesta vacía. */
export async function askProject(terminal: Interface, { githubBranch }: Found): Promise<Told> {
  const ask = async (question: string): Promise<string> => (await terminal.question(`\n${question}\n> `)).trim();
  const business = await ask('¿Qué negocio es, en qué país y quién usa la aplicación? El investigador busca en internet con esto: no pongas datos privados');
  const size = await ask('¿De qué tamaño es? Personas al mes, datos guardados y cuánto se puede gastar');
  const delicate = await ask('¿Qué datos delicados guarda y quién puede verlos?');
  const rules = await ask('¿Qué no puede pasar nunca? Por ejemplo, cobrar dos veces');
  const pulls = githubBranch !== null && /^s/i.test(await ask('¿Quieres que la fábrica suba los cambios a GitHub y abra pull requests? (sí o no)'));
  const url = pulls ? await ask('¿En qué dirección https:// la ven tus usuarios? Enter si todavía no está publicada') : '';
  return { business, size, delicate, rules, pulls, url };
}

/** La persona lee cada documento antes de que un agente lo dé por cierto. */
export async function askKnowledge(terminal: Interface, { documents, pages }: Equip): Promise<{ documents: Document[]; pages: Equip['pages'] }> {
  const yes = async (question: string): Promise<boolean> => /^s/i.test((await terminal.question(`\n${question} (sí o no)\n> `)).trim());
  const kept: Document[] = [];
  for (const document of documents) if (await yes(`${documentPreview(document)}\n\n¿Lo guardo?`)) kept.push(document);
  const list = pages.map(({ url, about }) => `- ${url}: ${about}`).join('\n');
  return { documents: kept, pages: pages.length > 0 && (await yes(`Sitios donde empezaría a buscar el investigador:\n${list}\n\n¿Los guardo?`)) ? pages : [] };
}

export function requirePerson(): void {
  if (!process.stdin.isTTY) throw new Error('Solo una persona puede decidir, desde una terminal interactiva.');
}
