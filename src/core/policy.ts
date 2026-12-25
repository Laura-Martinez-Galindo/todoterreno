import type { Config } from './config.ts';
import type { Risk, Ticket } from './ticket.ts';

const ORDER: readonly Risk[] = ['low', 'medium', 'high'];

const escape = (text: string) => text.replace(/[.+^${}()|[\]\\?]/g, '\\$&');

export function matches(path: string, patterns: readonly string[]): boolean {
  if (path.split('/').includes('..')) return false;
  return patterns.some((pattern) => {
    const body = pattern
      .split('**')
      .map((part) => part.split('*').map(escape).join('[^/]*'))
      .join('.*');
    return new RegExp(`^${body}$`, 'i').test(path);
  });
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
