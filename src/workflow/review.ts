import type { Failure, Report } from '../core/artifacts.ts';
import type { Input } from '../core/handoffs.ts';
import { lookFaults, lookHabits } from '../core/looks.ts';
import { reportFailure } from '../core/prompt.ts';
import { ATTACKS, type Attack } from '../core/security.ts';
import type { OpenApp } from './open-app.ts';
import type { Dependencies } from './ports.ts';

type Request = Omit<Input<'verify'>, 'app'>;
type Tools = Pick<Dependencies, 'agents' | 'openApp' | 'log'>;
type Assault = Omit<Input<'attack'>, 'app'>;
interface Result {
  readonly report: Report | null;
  /** Medidas de la aplicación que la persona debe conocer. */
  readonly notes: readonly string[];
  readonly failure: Omit<Failure, 'commit'> | null;
}

/** Una sesión de QA. */
export async function review(request: Request, cwd: string, deps: Tools): Promise<Result> {
  const result = await withApp(cwd, deps, (app) => judge(request, cwd, app, deps));
  return 'problem' in result ? { report: null, notes: [], failure: { source: 'abrir la aplicación', detail: result.problem } } : result;
}

/** Una sesión del equipo rojo, contra la copia local y nada más. */
export const attack = (request: Assault, cwd: string, deps: Tools): Promise<{ attacks: Attack[] } | { problem: string }> =>
  withApp(cwd, deps, async (app) => {
    deps.log(`Equipo rojo: intenta romper el cambio${app === null ? ' leyendo el código' : ' en la aplicación'}`);
    const reject = async ({ attacks }: { attacks: Attack[] }): Promise<string | null> => attackProblem(attacks, app === null ? null : await app.screenshots());
    const report = await deps.agents.ask('attack', { ...request, app: app?.url ?? null }, cwd, reject, app?.attacker);
    await app?.keep(`${request.ticket.id}-ataques`, names(report.attacks));
    return report;
  });

/** Abre la aplicación, pide un informe sobre `ids` y guarda sus capturas. */
export const inspectApp = (cwd: string, name: string, ids: readonly string[], deps: Tools, ask: (app: OpenApp | null, reject: (report: Report) => Promise<string | null>) => Promise<Report>): Promise<Report | { problem: string }> =>
  withApp(cwd, deps, async (app) => {
    const report = await ask(app, async (given) => reportProblem(given, ids, app === null ? null : await app.screenshots()));
    await app?.keep(name, cited(report));
    return report;
  });

/** Si el proyecto tiene aplicación, la abre limpia para esta sesión y la cierra al terminar. */
export async function withApp<T>(cwd: string, deps: Tools, work: (app: OpenApp | null) => Promise<T>): Promise<T | { problem: string }> {
  const app = await deps.openApp(cwd);
  if (app === null) return work(null);
  if ('problem' in app) return { problem: app.problem };
  try {
    return await work(app);
  } finally {
    await app.close();
  }
}

/** Sin ataque demostrado no hay hueco, y sin intentarlo no se puede decir que resistió. */
export function attackProblem(attacks: readonly Attack[], taken: readonly string[] | null): string | null {
  const missing = ATTACKS.filter((category) => !attacks.some((item) => item.category === category));
  if (missing.length > 0) return `Falta decir qué pasó con: ${missing.join(', ')}. Si no aplica, usa \`untested\` y explica por qué`;
  if (taken === null) return null;
  const unproven = attacks.find(({ result, screenshots }) => result === 'broke' && screenshots.length === 0);
  if (unproven !== undefined) return `«${unproven.goal}» no trae una captura que lo demuestre`;
  return inventedProblem(names(attacks), taken);
}

async function judge(request: Request, cwd: string, app: OpenApp | null, deps: Tools): Promise<Result> {
  deps.log(`QA comprueba cada criterio${app === null ? '' : ' usando la aplicación'}`);
  const { faults, habits } = await measured(app);
  const results = [...request.results, ...faults.map((note) => `${note}. Míralo tú. Es un fallo si lo causa este cambio; si ya pasaba, no lo reportes: el programa ya le avisa a la persona`)];
  const input = { ...request, results, app: app?.url ?? null };
  const reject = async (report: Report): Promise<string | null> => reportProblem(report, request.ticket.criteria.map(({ id }) => id), app === null ? null : await app.screenshots());
  // Sin pantalla, lo que se prueba son direcciones: el navegador solo sabe pedir, no enviar.
  const tools = request.ticket.profiles.includes('frontend') ? 'browser' : 'attacker';
  const report = await deps.agents.ask('verify', input, cwd, reject, app?.[tools]);
  await app?.keep(request.ticket.id, cited(report));
  const detail = reportFailure(report);
  return { report, notes: [...faults, ...habits], failure: detail === null ? null : { source: 'QA', detail } };
}

/** Lo que el programa puede medir en la aplicación sin gastar un agente. */
async function measured(app: OpenApp | null): Promise<{ readonly faults: string[]; readonly habits: string[] }> {
  if (app === null) return { faults: [], habits: [] };
  const { tooWide, look } = await app.measure();
  const named = (signs: readonly string[]): string[] => (signs.length === 0 ? [] : [`En la primera pantalla: ${signs.join('; ')}`]);
  return { faults: [...(tooWide === null ? [] : [tooWide]), ...(look === null ? [] : named(lookFaults(look)))], habits: look === null ? [] : named(lookHabits(look)).map((sign) => `Puede parecer plantilla. ${sign}`) };
}

/** El navegador muestra la ruta completa; solo cuenta el nombre. */
const fileName = (path: string): string => path.split(/[\\/]/).at(-1) ?? '';

/** QA no puede decir que usó la aplicación sin una captura que exista. `taken` es null si no había aplicación. */
export function reportProblem(report: Report, ids: readonly string[], taken: readonly string[] | null): string | null {
  const missing = ids.filter((id) => !report.criteria.some(({ criterion }) => criterion === id));
  if (missing.length > 0) return `Falta el resultado de ${missing.join(', ')}`;
  const used = report.criteria.filter(({ method }) => method === 'app');
  if (taken === null) return used.length === 0 ? null : 'No había una aplicación abierta: `method` debe ser `code`';
  if (used.length === 0) return 'Tenías la aplicación abierta y no la usaste. Comprueba en ella al menos lo que se pueda ver';
  return screenshotProblem(report, taken);
}

const names = (items: readonly { readonly screenshots: readonly string[] }[]): string[] => items.flatMap(({ screenshots }) => screenshots.map(fileName));
const cited = ({ criteria, findings }: Report): string[] => names([...criteria, ...findings]);

function screenshotProblem(report: Report, taken: readonly string[]): string | null {
  const unproven = report.criteria.find(({ method, screenshots }) => method === 'app' && screenshots.length === 0);
  if (unproven !== undefined) return `${unproven.criterion} dice que se comprobó en la aplicación, pero no trae capturas`;
  return inventedProblem(cited(report), taken);
}

function inventedProblem(shown: readonly string[], taken: readonly string[]): string | null {
  const invented = shown.find((name) => !taken.includes(name));
  return invented === undefined ? null : `La captura ${invented} no existe. Las que hay son: ${taken.join(', ') || 'ninguna'}`;
}
