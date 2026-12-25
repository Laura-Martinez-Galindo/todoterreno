import type { Finding, Ticket } from './ticket.ts';

export function assertBudget(name: string, text: string, limit: number): void {
  if (text.length > limit) {
    throw new Error(`${name}: ocupa ${text.length} caracteres y el tope es ${limit}.`);
  }
}

export function ticketText(ticket: Ticket): string {
  const list = (items: readonly string[]) => items.map((item) => `- ${item}`).join('\n') || '- (nada)';
  return [
    `# ${ticket.id}: ${ticket.title}`,
    ticket.problem,
    `## Criterios de aceptación\n${list(ticket.criteria.map(({ id, text }) => `${id}: ${text}`))}`,
    `## Interfaces públicas\n${list(ticket.interfaces)}`,
    `## Fuera de alcance\n${list(ticket.outOfScope)}`,
    `## Archivos previstos\n${list(ticket.files)}`,
  ].join('\n\n');
}

export function trimOutput(output: string, limit = 4000): string {
  return output.length <= limit ? output : `[... salida recortada ...]\n${output.slice(-limit)}`;
}

export const findingsText = (findings: readonly Finding[]): string =>
  findings.map((f) => `[${f.criterion}] ${f.problem}\nCómo reproducirlo: ${f.reproduction}`).join('\n\n');
