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
  references: ['investigar'],
  equip: ['investigar'],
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
  readonly stack?: unknown;
  readonly qualities?: unknown;
  readonly platform?: unknown;
}

/** La dirección dice qué es: una página, un celular o una consola. Una ventana de escritorio se usa como una página. */
const exploring = (app: unknown): readonly string[] => {
  if (typeof app !== 'string') return [];
  return [app.startsWith('celular:') ? 'explorar-celular' : app.startsWith('consola:') ? 'explorar-consola' : 'explorar-app'];
};

/** Con un estilo aprobado no llegan letras para escoger: solo cambia la distribución. */
const choosingStyle = (fonts: unknown): readonly string[] => (Array.isArray(fonts) && fonts.length > 0 ? ['direccion-visual'] : []);

/** Lo que se suma según lo que llega al paso. */
const BY_SITUATION: Partial<Record<StepName, (situation: Situation) => readonly string[]>> = {
  verify: ({ app }) => ['revision-con-evidencia', ...exploring(app)],
  whole: ({ app }) => ['revision-con-evidencia', ...exploring(app)],
  attack: ({ app }) => ['ataque', ...exploring(app)],
  tests: ({ ticket, platform }) => ['diseno-de-pruebas', ...(hasScreen(ticket) ? [platform === 'celular' ? 'pruebas-de-celular' : 'pruebas-de-pantalla'] : []), ...(hasMisuse(ticket) ? ['casos-de-abuso'] : [])],
  screens: ({ ticket, fonts }) => [...choosingStyle(fonts), 'proponer-pantallas', ...kindOf(ticket)],
  evidence: ({ qualities }) => ['investigar', ...(isWhole(qualities) ? ['fuentes-cientificas'] : [])],
  design: ({ stack, qualities }) => ['decidir-arquitectura', ...(isWhole(qualities) ? ['arquitectura-completa'] : usesReact(stack) ? ['que-libreria'] : [])],
};

export const skillsOf = (step: StepName, situation: Situation = {}): readonly string[] => BY_SITUATION[step]?.(situation) ?? STEP_SKILLS[step] ?? [];

/** Se compara la arquitectura de todo el proyecto, no una parte. */
const isWhole = (qualities: unknown): boolean => Array.isArray(qualities) && qualities.length > 0;

const usesReact = (stack: unknown): boolean => Array.isArray(stack) && stack.some((item) => String(item).startsWith('react '));

const kindOf = (ticket: unknown): readonly string[] => {
  const kind = (ticket as Partial<Ticket> | undefined)?.screenKind;
  return kind == null ? [] : [`tipo-${kind}`];
};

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
