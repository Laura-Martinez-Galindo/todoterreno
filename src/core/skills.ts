import type { Ticket } from './artifacts.ts';
import type { StepName } from './handoffs.ts';

/**
 * Las skills que el programa agrega a cada paso. El agente no las elige ni puede olvidarlas.
 * Máximo tres: con dos o tres, la mejora medida es de 19 puntos; con cuatro o más, de 10 (SkillsBench, arXiv 2602.12670, tabla 8).
 */
export const STEP_SKILLS: Partial<Record<StepName, readonly string[]>> = {
  spec: ['descubrimiento', 'requisitos'],
  tickets: ['dividir-trabajo', 'requisitos'],
  replan: ['dividir-trabajo', 'requisitos'],
  diagnose: ['requisitos'],
  research: ['investigar'],
  evidence: ['investigar'],
  references: ['investigar'],
  equip: ['investigar'],
  design: ['decidir-arquitectura'],
  contracts: ['reglas-de-arquitectura'],
  build: ['construir'],
  critique: ['mirar-pantallas'],
  audit: ['revisar-seguridad'],
  pipeline: ['publicar'],
  defend: ['defensa', 'diseno-de-pruebas'],
  lesson: ['reglas-aprendidas', 'diseno-de-pruebas'],
};

/** Lo que decide qué skills hacen falta. Sale de la entrada del paso, no del agente. */
interface Situation {
  readonly app?: unknown;
  readonly ticket?: unknown;
  readonly fonts?: unknown;
}

const exploring = (app: unknown): readonly string[] => (typeof app === 'string' ? ['explorar-app'] : []);

/** Con un estilo aprobado no llegan letras para escoger: solo cambia la distribución. */
const choosingStyle = (fonts: unknown): readonly string[] => (Array.isArray(fonts) && fonts.length > 0 ? ['direccion-visual'] : []);

/** Pasos que usan la aplicación, y cómo miran. */
const LOOKS: Partial<Record<StepName, string>> = { verify: 'revision-con-evidencia', whole: 'revision-con-evidencia', attack: 'ataque' };

export function skillsOf(step: StepName, { app, ticket, fonts }: Situation = {}): readonly string[] {
  const looks = LOOKS[step];
  if (looks !== undefined) return [looks, ...exploring(app)];
  if (step === 'tests') return ['diseno-de-pruebas', ...(hasScreen(ticket) ? ['pruebas-de-pantalla'] : []), ...(hasMisuse(ticket) ? ['casos-de-abuso'] : [])];
  if (step === 'screens') return [...choosingStyle(fonts), 'proponer-pantallas'];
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
