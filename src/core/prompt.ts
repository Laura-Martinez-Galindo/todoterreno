import type { Failure, Report } from './artifacts.ts';

export function assertBudget(name: string, text: string, limit: number): void {
  if (text.length > limit) throw new Error(`${name}: ocupa ${text.length} caracteres y el tope es ${limit}.`);
}

export function trimOutput(output: string, limit = 4000): string {
  return output.length <= limit ? output : `[... salida recortada ...]\n${output.slice(-limit)}`;
}

/** Un criterio sin cumplir cuenta como fallo aunque QA no lo haya descrito aparte. */
export function reportFailure(report: Report): string | null {
  const unmet = report.criteria.filter(({ met }) => !met).map((c) => `[${c.criterion}] No se cumple: ${c.evidence}`);
  const found = report.findings.map((f) => `[${f.criterion}] ${f.problem}\nCómo reproducirlo: ${f.reproduction}`);
  return [...unmet, ...found].join('\n\n') || null;
}

export const failureText = ({ source, detail }: Failure): string => `«${source}»:\n${detail}`;
