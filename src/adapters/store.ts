import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { configSchema, type Config } from '../core/config.ts';
import { ticketSchema, type Ticket, type TicketDraft } from '../core/ticket.ts';
import type { RunResult } from '../workflow/ports.ts';
import { git } from './git.ts';

const approvalSchema = z.strictObject({ sha256: z.string(), approvedAt: z.string() });
const runSchema = z.strictObject({
  ticketId: z.string(),
  base: z.string(),
  status: z.enum(['ready', 'stopped']),
  reason: z.string(),
  branch: z.string().nullable(),
  failures: z.array(z.string()),
});

const hash = (ticket: Ticket) => createHash('sha256').update(JSON.stringify(ticketSchema.parse(ticket))).digest('hex');
const ticketPath = (repo: string, id: string) => join(repo, 'tickets', `${id}.json`);
const approvalPath = (repo: string, id: string) => join(repo, 'tickets', `${id}.approval.json`);
const runPath = (repo: string, id: string) => join(repo, '.factory', 'runs', `${id}.json`);

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));

/** La configuración sale del commit base: un cambio sin integrar no puede relajar sus propios controles. */
export const loadConfig = async (repo: string, commit: string): Promise<Config> =>
  configSchema.parse(JSON.parse(await git(repo, 'show', `${commit}:factory.config.json`)));

export const loadTicket = async (repo: string, id: string): Promise<Ticket> =>
  ticketSchema.parse(await readJson(ticketPath(repo, id)));

export async function saveTickets(repo: string, drafts: readonly TicketDraft[], spec: string | null): Promise<Ticket[]> {
  await mkdir(join(repo, 'tickets'), { recursive: true });
  const used = (await readdir(join(repo, 'tickets'))).map((name) => Number(/^T(\d+)\.json$/.exec(name)?.[1] ?? 0));
  const first = Math.max(0, ...used) + 1;
  const tickets = drafts.map((draft, index) =>
    ticketSchema.parse({ ...draft, id: `T${String(first + index).padStart(3, '0')}`, spec }),
  );
  for (const ticket of tickets) await writeJson(ticketPath(repo, ticket.id), ticket);
  return tickets;
}

export const saveApproval = (repo: string, ticket: Ticket): Promise<void> =>
  writeJson(approvalPath(repo, ticket.id), { sha256: hash(ticket), approvedAt: new Date().toISOString() });

export async function requireApproval(repo: string, ticket: Ticket): Promise<void> {
  const approval = approvalSchema.parse(
    await readJson(approvalPath(repo, ticket.id)).catch(() => {
      throw new Error(`${ticket.id} no está aprobado. Usa: npm run factory -- approve ${ticket.id}`);
    }),
  );
  if (approval.sha256 !== hash(ticket)) throw new Error(`${ticket.id} cambió después de aprobarse. Apruébalo otra vez.`);
}

export const saveRun = (repo: string, run: RunResult): Promise<void> => writeJson(runPath(repo, run.ticketId), run);

export const loadRun = async (repo: string, id: string): Promise<RunResult> => runSchema.parse(await readJson(runPath(repo, id)));
