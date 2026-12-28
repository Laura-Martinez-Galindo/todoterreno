import type { Failure, Report } from '../core/artifacts.ts';
import type { Input } from '../core/handoffs.ts';
import { reportFailure } from '../core/prompt.ts';
import type { Dependencies, OpenApp } from './ports.ts';

type Request = Omit<Input<'verify'>, 'app'>;
type Tools = Pick<Dependencies, 'agents' | 'openApp' | 'log'>;
interface Result {
  readonly report: Report | null;
  readonly failure: Omit<Failure, 'commit'> | null;
}

/** Una sesión de QA. Si el proyecto tiene aplicación, la abre limpia para esta sesión y la cierra al terminar. */
export async function review(request: Request, cwd: string, deps: Tools): Promise<Result> {
  const app = await deps.openApp(cwd);
  if (app === null) return judge(request, cwd, null, deps);
  if ('problem' in app) return { report: null, failure: { source: 'abrir la aplicación', detail: app.problem } };
  try {
    return await judge(request, cwd, app, deps);
  } finally {
    await app.close();
  }
}

async function judge(request: Request, cwd: string, app: OpenApp | null, deps: Tools): Promise<Result> {
  deps.log(`QA ${request.mode === 'attack' ? 'intenta romper el cambio' : 'comprueba cada criterio'}${app === null ? '' : ' usando la aplicación'}`);
  const input = { ...request, app: app === null ? null : app.url };
  const reject = async (report: Report): Promise<string | null> => reportProblem(report, request, app === null ? null : await app.screenshots());
  const report = await deps.agents.ask('verify', input, cwd, reject, app?.browser);
  await app?.keep(request.ticket.id, cited(report));
  const detail = reportFailure(report);
  return { report, failure: detail === null ? null : { source: 'QA', detail } };
}

/** El navegador muestra la ruta completa; solo cuenta el nombre. */
const fileName = (path: string): string => path.split(/[\\/]/).at(-1) ?? '';

/** QA no puede decir que usó la aplicación sin una captura que exista. `taken` es null si no había aplicación. */
export function reportProblem(report: Report, { ticket }: Pick<Request, 'ticket'>, taken: readonly string[] | null): string | null {
  const missing = ticket.criteria.filter(({ id }) => !report.criteria.some(({ criterion }) => criterion === id));
  if (missing.length > 0) return `Falta el resultado de ${missing.map(({ id }) => id).join(', ')}`;
  const used = report.criteria.filter(({ method }) => method === 'app');
  if (taken === null) return used.length === 0 ? null : 'No había una aplicación abierta: `method` debe ser `code`';
  if (used.length === 0) return 'Tenías la aplicación abierta y no la usaste. Comprueba en ella al menos lo que se pueda ver';
  return screenshotProblem(report, taken);
}

const cited = ({ criteria, findings }: Report): string[] => [...criteria, ...findings].flatMap(({ screenshots }) => screenshots.map(fileName));

function screenshotProblem(report: Report, taken: readonly string[]): string | null {
  const unproven = report.criteria.find(({ method, screenshots }) => method === 'app' && screenshots.length === 0);
  if (unproven !== undefined) return `${unproven.criterion} dice que se comprobó en la aplicación, pero no trae capturas`;
  const invented = cited(report).find((name) => !taken.includes(name));
  return invented === undefined ? null : `La captura ${invented} no existe. Las que hay son: ${taken.join(', ') || 'ninguna'}`;
}
