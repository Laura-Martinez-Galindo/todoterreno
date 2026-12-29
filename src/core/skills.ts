import type { Ticket } from './artifacts.ts';
import type { StepName } from './handoffs.ts';

/**
 * Las skills que el programa agrega a cada paso. El agente no las elige ni puede olvidarlas.
 * Máximo tres: con cuatro o más, la mejora medida cae de 18,6 a 5,9 puntos (SkillsBench, arXiv 2602.12670, tabla 5).
 */
export const STEP_SKILLS: Partial<Record<StepName, readonly string[]>> = {
  spec: ['descubrimiento', 'requisitos'],
  tickets: ['dividir-trabajo', 'requisitos'],
  replan: ['dividir-trabajo', 'requisitos'],
  research: ['investigar'],
  design: ['decidir-arquitectura'],
  contracts: ['reglas-de-arquitectura'],
  build: ['construir'],
  screens: ['proponer-pantallas', 'frontend'],
  defend: ['defensa', 'diseno-de-pruebas'],
  lesson: ['reglas-aprendidas', 'diseno-de-pruebas'],
};

/** Lo que decide qué skills hacen falta. Sale de la entrada del paso, no del agente. */
interface Situation {
  readonly app?: unknown;
  readonly ticket?: unknown;
}

const exploring = (app: unknown): readonly string[] => (typeof app === 'string' ? ['explorar-app'] : []);

export function skillsOf(step: StepName, { app, ticket }: Situation = {}): readonly string[] {
  if (step === 'verify') return ['revision-con-evidencia', ...exploring(app)];
  if (step === 'attack') return ['ataque', ...exploring(app)];
  if (step === 'tests') return ['diseno-de-pruebas', ...(hasScreen(ticket) ? ['pruebas-de-pantalla'] : []), ...(hasMisuse(ticket) ? ['casos-de-abuso'] : [])];
  return STEP_SKILLS[step] ?? [];
}

const hasScreen = (ticket: unknown): boolean => (ticket as Partial<Ticket> | undefined)?.profiles?.includes('frontend') ?? false;

const hasMisuse = (ticket: unknown): boolean => (ticket as Partial<Ticket> | undefined)?.misuse?.some(({ criterion }) => criterion !== null) ?? false;

/** Las fuentes son para quien mantiene la skill; el agente no las necesita. */
export const withoutSources = (skill: string): string => skill.split(/^## Fuentes$/m)[0]?.trim() ?? '';

/** Archivos propios de un paso, en el orden en que los lee el agente. */
export const instructionFiles = (role: string, step: StepName, situation?: Situation): string[] => [
  `agents/${role}.md`,
  `agents/${role}.${step}.md`,
  ...skillsOf(step, situation).map((name) => `skills/${name}.md`),
];
