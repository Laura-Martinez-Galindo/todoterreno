import { brief, plain } from './brief.ts';
import { type StepName, STEPS } from './handoffs.ts';

/** Convierte la entrada validada en el único texto que ve el agente. */
export function inputText(step: StepName, input: unknown): string {
  const checked: Record<string, unknown> = STEPS[step].receives.parse(input);
  return Object.entries(brief(step, checked))
    .filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))
    .map(([name, value]) => `## ${name}\n${plain(value)}`)
    .join('\n\n');
}
