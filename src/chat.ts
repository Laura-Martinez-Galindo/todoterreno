import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { saveKnowledge } from './adapters/prepare.ts';
import { readJson, writeJson } from './adapters/files.ts';
import { changedFiles, type Context } from './context.ts';
import { type Asked, askedFor, askedKnowledge, type Found, type Question, type Reply, together } from './core/chat.ts';
import { z } from 'zod';
import { configSchema } from './core/config.ts';
import { findMissing } from './core/detector.ts';
import { equipSchema, resourcesOf } from './core/equip.ts';
import { chosenText, decisionText } from './core/present.ts';
import { PROJECT } from './core/qualities.ts';
import type { PersonAction, State } from './core/state.ts';
import { acceptsSuggestions, type Suggestion, suggestionsSchema, suggestionsText, withSuggestions } from './core/suggest.ts';
import { tasteDraftSchema } from './core/tastes.ts';
import { decide } from './workflow/decide.ts';
import { propose } from './workflow/tastes.ts';

/** Una pregunta lista para mostrarse: lo que hay que leer y cómo se guarda la respuesta. */
interface Ready extends Pick<Asked, 'question' | 'replies' | 'free'> {
  readonly id: string;
  readonly kind: string;
  readonly text: string;
  readonly alone?: boolean;
  readonly apply: (reply: NonNullable<Reply>) => Promise<void>;
}

const foundPath = (repo: string): string => join(repo, '.factory', 'equipar.json');
const foundSchema = equipSchema.pick({ documents: true, pages: true });
export const saveFound = (repo: string, { documents, pages }: Found): Promise<void> => writeJson(foundPath(repo), { documents, pages });

const markOf = (...parts: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 8);
/** La marca cambia si cambia lo que se leyó: una respuesta vieja no aprueba algo nuevo. */
const marked = (question: Question, text: string): Question => ({ ...question, question: `${question.question} [${markOf(question, text)}]` });

/** Cada sugerencia recuerda qué texto leyó Claude: si la fábrica lo cambia, deja de mostrarse. */
const savedSchema = z.record(z.string(), z.strictObject({ read: z.string(), items: suggestionsSchema }));
const suggestionsPath = (repo: string): string => join(repo, '.factory', 'sugerencias.json');
async function suggestedFor(repo: string, id: string, text: string): Promise<readonly Suggestion[]> {
  const saved = (await readJson(suggestionsPath(repo), savedSchema))?.[id];
  return saved?.read === markOf(text) ? saved.items : [];
}

/** Guarda lo que Claude Code sugiere sobre algo que la persona está por aprobar. No cambia el plan ni responde. */
export async function suggest(deps: Context, id: string | undefined, file: string | undefined): Promise<string> {
  const items = file === undefined ? null : await readJson(file, suggestionsSchema);
  if (id === undefined || items === null) throw new Error('Usa: sugerir <id> --archivo <ruta>, con una lista JSON de hasta dos { "title", "detail" }.');
  const state = await deps.store.state(deps.config);
  const item = findMissing(state).person.find(({ action }) => action.id === id);
  if (item === undefined || !acceptsSuggestions(item.action.kind)) throw new Error(`${id} no espera una aprobación que se pueda corregir.`);
  const text = decisionText(state, item.action, await changedFiles(item.action, deps));
  const saved = await readJson(suggestionsPath(deps.repo), savedSchema);
  await writeJson(suggestionsPath(deps.repo), { ...saved, [id]: { read: markOf(text), items } });
  return `Guardé ${items.length} sugerencia(s) para ${id}. Corre «preguntar» otra vez: ya salen como opciones.`;
}

async function knowledge({ repo }: Context): Promise<Ready | null> {
  const found = await readJson(foundPath(repo), foundSchema);
  const next = found === null ? null : askedKnowledge(found);
  if (found === null || next === null) return null;
  const { asked, text } = next;
  const { document } = asked.action;
  return {
    ...asked,
    id: asked.action.id,
    kind: 'knowledge',
    text,
    question: marked(asked.question, text),
    async apply({ accept }) {
      const current = await readJson(join(repo, 'factory.config.json'), configSchema);
      if (current === null) throw new Error('Falta factory.config.json.');
      const [documents, pages] = document === null ? [[], found.pages] : [[document], []];
      if (accept) await saveKnowledge(repo, documents, resourcesOf(documents, pages, current.resources));
      const rest: Found = document === null ? { documents: [], pages: [] } : { documents: found.documents.slice(1), pages: found.pages };
      await (askedKnowledge(rest) === null ? rm(foundPath(repo)) : saveFound(repo, rest));
    },
  };
}

/** `choose` guarda el texto de la opción, no su número. */
function wholeReply(state: State, { kind, id }: PersonAction, reply: NonNullable<Reply>): NonNullable<Reply> {
  if (kind !== 'choose') return reply;
  const decision = state.decisions.find((entry) => entry.decision.id === id)?.decision;
  return !reply.accept || reply.choice === undefined || decision === undefined ? reply : { accept: true, choice: chosenText(decision, reply.choice) };
}

/** Todo lo que se puede contestar ahora, sin lo que la persona dejó para después. */
export async function ready(deps: Context, skipped: readonly string[] = []): Promise<Ready[]> {
  const state = await deps.store.state(deps.config);
  const learned = await knowledge(deps);
  const pending = findMissing(state).person.filter(({ action }) => !skipped.includes(action.id));
  const actions = await Promise.all(pending.map(async (item): Promise<Ready> => {
    const plain = decisionText(state, item.action, await changedFiles(item.action, deps));
    const items = await suggestedFor(deps.repo, item.action.id, plain);
    const asked = withSuggestions(askedFor(state, item), items);
    const text = `${plain}${suggestionsText(items)}`;
    const alone = state.decisions.some(({ decision }) => decision.id === item.action.id && decision.spec === PROJECT);
    return { ...asked, ...item.action, alone, text, question: marked(asked.question, text), apply: (reply) => decide(state, item.action, wholeReply(state, item.action, reply), deps) };
  }));
  return [...(learned === null || skipped.includes(learned.id) ? [] : [learned]), ...actions];
}

export async function askText(deps: Context, skipped: readonly string[]): Promise<string> {
  const items = together(await ready(deps, skipped));
  if (items.length === 0) return 'No hay nada que preguntar. Continúa con: seguir';
  const text = items.map((item) => item.text).join(`\n\n${'─'.repeat(40)}\n\n`);
  const path = join(deps.repo, '.factory', 'decision.md');
  await mkdir(join(deps.repo, '.factory'), { recursive: true });
  await writeFile(path, `${text}\n`);
  return `LO QUE LA PERSONA DEBE LEER. Muéstralo completo en el chat, sin resumir ni opinar por ella. También está en ${path}\n\n${text}\n\nDESPUÉS llama a AskUserQuestion con exactamente esto:\n${JSON.stringify({ questions: items.map(({ question }) => question) })}`;
}

/** Claude Code lo escribe con las palabras de la persona; ella decide si vale siempre y dónde. */
export async function remember(file: string, store: Context['store']): Promise<string> {
  const taste = await propose(tasteDraftSchema.parse(JSON.parse(await readFile(file, 'utf8'))), store);
  return taste === null ? 'Eso ya se le preguntó. No hace falta guardarlo otra vez.' : `${taste.id} espera su decisión. Corre: preguntar`;
}
