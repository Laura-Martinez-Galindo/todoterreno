import type { Config } from './config.ts';
import type { Risk, Ticket } from './ticket.ts';

const ORDER: readonly Risk[] = ['low', 'medium', 'high'];

const escape = (text: string) => text.replace(/[.+^${}()|[\]\\?]/g, '\\$&');

/** Un patrón que empieza con `!` excluye y siempre gana, sin importar el orden. */
export function matches(path: string, patterns: readonly string[]): boolean {
  if (path.split('/').includes('..')) return false;
  const excluded = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1));
  const included = patterns.filter((pattern) => !pattern.startsWith('!'));
  return included.some((pattern) => glob(pattern).test(path)) && !excluded.some((pattern) => glob(pattern).test(path));
}

function glob(pattern: string): RegExp {
  const body = pattern
    .split('**')
    .map((part) => part.split('*').map(escape).join('[^/]*'))
    .join('.*');
  return new RegExp(`^${body}$`, 'i');
}

export function filesOutside(changed: readonly string[], allowed: readonly string[]): string[] {
  return changed.filter((path) => !matches(path, allowed));
}

export function highestRisk(...risks: readonly Risk[]): Risk {
  return ORDER[Math.max(...risks.map((risk) => ORDER.indexOf(risk)))] ?? 'high';
}

/** El código fija el mínimo: un agente puede subir el riesgo, nunca bajarlo. */
export function minimumRisk(files: readonly string[], rules: Config['risk']): Risk {
  if (files.some((path) => matches(path, rules.high))) return 'high';
  if (files.some((path) => matches(path, rules.medium))) return 'medium';
  return 'low';
}

export const ticketRisk = (ticket: Pick<Ticket, 'files' | 'risk'>, rules: Config['risk']): Risk =>
  highestRisk(ticket.risk, minimumRisk(ticket.files, rules));

export const verifierRuns = (risk: Risk): number => ({ low: 0, medium: 1, high: 2 })[risk];
