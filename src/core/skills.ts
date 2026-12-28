import type { StepName } from './handoffs.ts';

/**
 * Las skills que el programa agrega a cada paso. El agente no las elige ni puede olvidarlas.
 * Máximo tres: con cuatro o más, la mejora medida cae de 18,6 a 5,9 puntos (SkillsBench, arXiv 2602.12670, tabla 5).
 */
export const STEP_SKILLS: Partial<Record<StepName, readonly string[]>> = {
  spec: ['descubrimiento', 'requisitos'],
  tickets: ['dividir-trabajo', 'requisitos'],
  replan: ['dividir-trabajo', 'requisitos'],
};

/** Las fuentes son para quien mantiene la skill; el agente no las necesita. */
export const withoutSources = (skill: string): string => skill.split(/^## Fuentes$/m)[0]?.trim() ?? '';

/** Archivos propios de un paso, en el orden en que los lee el agente. */
export const instructionFiles = (role: string, step: StepName): string[] => [
  `agents/${role}.md`,
  `agents/${role}.${step}.md`,
  ...(STEP_SKILLS[step] ?? []).map((name) => `skills/${name}.md`),
];
