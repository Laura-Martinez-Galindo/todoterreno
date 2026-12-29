import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  type Decision, decisionSchema, lessonSchema, runSchema, type Spec, specSchema, type Ticket, ticketSchema,
} from '../core/artifacts.ts';
import { type Config, configSchema } from '../core/config.ts';
import type { State } from '../core/detector.ts';
import { signalSchema } from '../core/evals.ts';
import { noteSchema } from '../core/inbox.ts';
import { screensSchema } from '../core/screens.ts';
import type { Store } from '../workflow/ports.ts';
import { git, isMerged } from './git.ts';

/** Las tres propuestas de cada ticket: sus datos en un archivo y sus páginas al lado. */
const screenFiles = (root: string): Pick<Store, 'saveScreens' | 'chosenScreen'> => ({
  async saveScreens(screens, pages = []) {
    await mkdir(join(root, screens.id), { recursive: true });
    for (const { file, html } of pages) await writeFile(join(root, screens.id, file), html);
    await writeJson(join(root, `${screens.id}.json`), screensSchema.parse(screens));
  },
  async chosenScreen(id) {
    const screens = await readJson(join(root, `${id}.json`), screensSchema);
    if (screens?.choice == null) return null;
    const html = await readFile(join(root, id, screens.choice), 'utf8');
    return screens.note === '' ? html : `Ajuste que pidió la persona: ${screens.note}\n\n${html}`;
  },
});

const approvalSchema = z.strictObject({ sha256: z.string(), approvedAt: z.string() });
const FOLDERS = { S: 'specs', D: 'decisions', T: 'tickets', L: 'lessons', N: 'signals', P: 'inbox' } as const;

export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

const isMissing = (error: unknown): boolean => error instanceof Error && 'code' in error && error.code === 'ENOENT';

/** null solo si el archivo no existe. Un archivo dañado es un error, no una ausencia. */
export async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  const text = await readFile(path, 'utf8').catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });
  if (text === null) return null;
  try {
    return schema.parse(JSON.parse(text));
  } catch (error) {
    throw new Error(`${path} no es válido: ${error instanceof Error ? error.message : ''}`);
  }
}

/** La configuración sale del último commit: un cambio sin integrar no puede relajar sus propios controles. */
export const loadConfig = async (repo: string, commit: string): Promise<Config> =>
  configSchema.parse(JSON.parse(await git(repo, 'show', `${commit}:factory.config.json`)));

/** La huella cubre el texto y las decisiones de las que depende: si cambia algo, hay que aprobar otra vez. */
function fingerprint(item: Spec | Ticket, decisions: readonly Decision[]): string {
  const content =
    'request' in item
      ? { ...specSchema.parse(item), questions: [] }
      : [ticketSchema.parse(item), decisions.filter(({ id }) => item.decisions.includes(id)).map(({ id, choice }) => [id, choice])];
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

export function fileStore(repo: string, skillsDir: string, config: Config): Store {
  const root = join(repo, 'factory');
  const path = (folder: string, id: string) => join(root, folder, `${id}.json`);
  const ids = async (folder: string): Promise<string[]> => {
    const files = await readdir(join(root, folder)).catch((error: unknown) => {
      if (isMissing(error)) return [];
      throw error;
    });
    return files.filter((name) => /^[SDTLNP]\d+\.json$/.test(name)).map((name) => name.slice(0, -5)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  };
  const loadAll = async <T>(folder: string, schema: z.ZodType<T>): Promise<T[]> =>
    (await Promise.all((await ids(folder)).map((id) => readJson(path(folder, id), schema)))).filter((item) => item !== null);
  const isApproved = async (item: Spec | Ticket, decisions: readonly Decision[]) =>
    (await readJson(path('approvals', item.id), approvalSchema))?.sha256 === fingerprint(item, decisions);
  const merged = (commit: string | null | undefined) => (commit == null ? Promise.resolve(false) : isMerged(repo, commit));

  async function state(): Promise<State> {
    const decisions = await loadAll('decisions', decisionSchema);
    const specs = await loadAll('specs', specSchema);
    const tickets = await loadAll('tickets', ticketSchema);
    const lessons = await loadAll('lessons', lessonSchema);
    return {
      config,
      specs: await Promise.all(specs.map(async (spec) => ({ spec, approved: await isApproved(spec, decisions) }))),
      decisions: await Promise.all(decisions.map(async (decision) => ({ decision, merged: await merged(decision.contracts?.commit) }))),
      tickets: await Promise.all(
        tickets.map(async (ticket) => {
          const run = await readJson(path('runs', ticket.id), runSchema);
          return { ticket, run, approved: await isApproved(ticket, decisions), merged: await merged(run?.commit) };
        }),
      ),
      screens: await loadAll('screens', screensSchema),
      notes: await loadAll('inbox', noteSchema),
      signals: await loadAll('signals', signalSchema),
      lessons: await Promise.all(lessons.map(async (lesson) => ({ lesson, merged: await merged(lesson.commit) }))),
    };
  }

  return {
    state,
    nextId: async (kind) => `${kind}${String(Number((await ids(FOLDERS[kind])).at(-1)?.slice(1) ?? 0) + 1).padStart(3, '0')}`,
    saveSpec: (spec) => writeJson(path('specs', spec.id), specSchema.parse(spec)),
    saveDecision: (decision) => writeJson(path('decisions', decision.id), decisionSchema.parse(decision)),
    saveTicket: (ticket) => writeJson(path('tickets', ticket.id), ticketSchema.parse(ticket)),
    saveRun: (run) => writeJson(path('runs', run.ticket), runSchema.parse(run)),
    saveLesson: (lesson) => writeJson(path('lessons', lesson.id), lessonSchema.parse(lesson)),
    saveSignal: (signal) => writeJson(path('signals', signal.id), signalSchema.parse(signal)),
    saveNote: (note) => writeJson(path('inbox', note.id), noteSchema.parse(note)),
    ...screenFiles(join(root, 'screens')),
    approve: async (item) => {
      const sha256 = fingerprint(item, await loadAll('decisions', decisionSchema));
      await writeJson(path('approvals', item.id), { sha256, approvedAt: new Date().toISOString() });
    },
    revoke: (id) => rm(path('approvals', id), { force: true }),
    charter: async () => (config.charter === null ? null : git(repo, 'show', `HEAD:${config.charter}`)),
    skills: (names) =>
      Promise.all(names.map((name) => (name.startsWith('factory:') ? readFile(join(skillsDir, `${name.slice(8)}.md`), 'utf8') : git(repo, 'show', `HEAD:${name}`)))),
  };
}
