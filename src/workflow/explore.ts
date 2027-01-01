import type { Failure, Ticket } from '../core/artifacts.ts';
import { both, type Stumble, stumbleText, without } from '../core/wander.ts';
import { isWeb } from '../core/apps.ts';
import { setup } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';
import { withApp } from './review.ts';

interface Target {
  readonly ticket: Ticket;
  readonly base: string;
  readonly cwd: string;
  readonly workspace: Workspace;
}
interface Record {
  readonly failures: readonly Failure[];
  readonly notices: string[];
}

const SOURCE = 'clics al azar';

/** Cada vez abre la aplicación de nuevo. Que no abra ya lo dijo QA. */
async function walk(cwd: string, seed: number, deps: Dependencies): Promise<Stumble[]> {
  const result = await withApp(cwd, deps, async (app) => (app === null ? [] : app.wander(seed).catch(() => [])));
  return 'problem' in result ? [] : result;
}

/**
 * Después de QA, el programa toca la aplicación al azar. Solo devuelve el trabajo por algo que se repite, que no pasaba
 * antes del cambio, y una sola vez: si sigue, lo decide la persona.
 */
export async function explore({ ticket, base, cwd, workspace }: Target, record: Record, deps: Dependencies): Promise<Omit<Failure, 'commit'> | null> {
  const { app } = deps.config;
  if (!isWeb(app) && app?.kind !== 'android') return null;
  const seed = Number(ticket.id.slice(1));
  deps.log('Control: usa la aplicación con clics al azar');
  const first = await walk(cwd, seed, deps);
  if (first.length === 0) return null;
  const repeated = both(first, await walk(cwd, seed, deps));
  if (repeated.length === 0) return null;
  deps.log('Control: mira si eso ya pasaba antes del cambio');
  const before = await workspace.open(base);
  await setup(before, deps);
  const known = [...(await walk(before, seed, deps)), ...(await walk(before, seed + 1, deps))];
  const fresh = without(repeated, known);
  const old = both(repeated, known);
  record.notices.push(...old.map((item) => `Ya pasaba antes de este cambio. Con clics al azar: ${stumbleText(item)}`));
  if (fresh.length === 0) return null;
  if (record.failures.some(({ source }) => source === SOURCE)) {
    record.notices.push(...fresh.map((item) => `Sigue pasando con clics al azar: ${stumbleText(item)}`));
    return null;
  }
  return { source: SOURCE, detail: `El programa usó la aplicación con clics al azar y algo se rompió dos veces seguidas. Antes de este cambio no lo vio:\n${fresh.map((item) => `- ${stumbleText(item)}`).join('\n')}` };
}
