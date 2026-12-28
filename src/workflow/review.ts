import type { Failure, Report } from '../core/artifacts.ts';
import type { Input } from '../core/handoffs.ts';
import { reportFailure } from '../core/prompt.ts';
import type { Dependencies, OpenApp } from './ports.ts';

type Request = Omit<Input<'verify'>, 'app'>;
interface Result {
  readonly report: Report | null;
  readonly failure: Omit<Failure, 'commit'> | null;
}

/** Una sesión de QA. Si el proyecto tiene aplicación, la abre limpia para esta sesión y la cierra al terminar. */
export async function review(request: Request, cwd: string, deps: Dependencies): Promise<Result> {
  const opened = await deps.openApp(cwd);
  if (opened !== null && 'problem' in opened) return { report: null, failure: { source: 'abrir la aplicación', detail: opened.problem } };
  try {
    deps.log(request.mode === 'attack' ? 'QA: intenta romper el cambio' : `QA: comprueba cada criterio${opened === null ? '' : ' usando la aplicación'}`);
    const input = { ...request, app: opened?.url ?? null };
    const report = await deps.agents.ask('verify', input, cwd, async (output) => reportProblem(output, request, (await opened?.screenshots()) ?? null), opened?.browser);
    await opened?.keep(request.ticket.id, report.criteria.flatMap(({ screenshots }) => screenshots));
    const detail = reportFailure(report);
    return { report, failure: detail === null ? null : { source: 'QA', detail } };
  } finally {
    await (opened as OpenApp | null)?.close();
  }
}

/** QA no puede decir que usó la aplicación sin una captura que exista. `taken` es null si no había aplicación. */
export function reportProblem({ criteria }: Report, { ticket }: Pick<Request, 'ticket'>, taken: readonly string[] | null): string | null {
  const missing = ticket.criteria.filter(({ id }) => !criteria.some(({ criterion }) => criterion === id));
  if (missing.length > 0) return `Falta el resultado de ${missing.map(({ id }) => id).join(', ')}`;
  const used = criteria.filter(({ method }) => method === 'app');
  if (taken === null) return used.length === 0 ? null : 'No había una aplicación abierta: `method` debe ser `code`';
  if (used.length === 0) return 'Tenías la aplicación abierta y no la usaste. Comprueba en ella al menos lo que se pueda ver';
  const unproven = used.find(({ screenshots }) => screenshots.length === 0);
  if (unproven !== undefined) return `${unproven.criterion} dice que se comprobó en la aplicación, pero no trae capturas`;
  const invented = criteria.flatMap(({ screenshots }) => screenshots).find((name) => !taken.includes(name));
  return invented === undefined ? null : `La captura ${invented} no existe. Las que hay son: ${taken.join(', ') || 'ninguna'}`;
}
