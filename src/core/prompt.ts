import type { Failure, Report } from './artifacts.ts';
import type { Breach, Defense } from './security.ts';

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

export const breachText = ({ id, category, goal, steps, evidence }: Breach): string => `[${id}, ${category}] ${goal}\nCómo se logró: ${steps}\nQué pasó: ${evidence}`;

/** Una defensa equivocada engaña más que ninguna: se entrega como propuesta, junto al ataque real. */
export const defenseText = (breach: Breach, defense: Defense | undefined): string =>
  defense === undefined
    ? breachText(breach)
    : [breachText(breach), `Causa probable: ${defense.cause}`, `Defensa propuesta: ${defense.defense}`, ...(defense.siblings.length > 0 ? [`Revisa el mismo hueco en: ${defense.siblings.join(', ')}`] : [])].join('\n');

export const failureText = ({ source, detail }: Failure): string => `«${source}»:\n${detail}`;

/** El segundo intento es una sesión nueva: sin su entrega anterior, repetiría todo el trabajo por un detalle. */
export const retryText = (task: string, reply: unknown, problem: string): string =>
  `${task}\n\n## Tu entrega anterior\n${JSON.stringify(reply ?? null)}\n\n## Qué corregir en ella\n${problem}\nCorrige solo eso y conserva lo demás. Los archivos que escribiste, las capturas y la aplicación siguen ahí.`;
