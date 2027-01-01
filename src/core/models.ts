import type { Config } from './config.ts';
import { type StepName, STEPS } from './handoffs.ts';

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
interface Brain {
  readonly model: string;
  /** Cuánto piensa antes de entregar. */
  readonly effort: Effort;
}

const SONNET: Brain = { model: 'sonnet', effort: 'medium' };
const OPUS: Brain = { model: 'opus', effort: 'medium' };
const QUICK: Brain = { model: 'opus', effort: 'low' };
const HAIKU: Brain = { model: 'haiku', effort: 'high' };

/**
 * Por paso y no por agente: el que dibuja necesita más que el que solo mira el dibujo.
 * Sonnet, donde el programa o las pruebas atrapan el error. Opus pensando poco, donde hace falta criterio y la tarea es corta. Opus normal, donde un error se paga en todo lo que sigue.
 * Haiku, solo para contestar preguntas cerradas con una cita que el programa comprueba. Las fuentes están en docs/como-funciona.md.
 */
const BRAINS: Readonly<Record<StepName, Brain>> = {
  spec: OPUS, tickets: OPUS, replan: OPUS, diagnose: OPUS,
  research: SONNET, evidence: SONNET, references: SONNET, equip: SONNET,
  qualities: OPUS, design: OPUS, contracts: OPUS,
  screens: OPUS, critique: QUICK, style: QUICK,
  tests: QUICK, lesson: QUICK,
  build: SONNET, pipeline: SONNET,
  verify: QUICK, whole: QUICK,
  audit: OPUS, attack: OPUS, defend: OPUS,
  judge: HAIKU, case: QUICK, improve: OPUS,
};

const MAX_USD = 3;

/** Lo que `preparar` escribía en todos los proyectos hasta la 0.22: nadie lo escogió, así que no manda sobre la tabla. */
const wasDefault = (role: string, model: string): boolean => model === (role === 'builder' ? 'sonnet' : 'opus');

export function brainOf({ agents }: Pick<Config, 'agents'>, step: StepName): Brain & { readonly maxUsd: number } {
  const { role } = STEPS[step];
  const { model, effort, maxUsd = MAX_USD } = agents[role] ?? {};
  const own = BRAINS[step];
  if (model === undefined || (effort === undefined && wasDefault(role, model))) return { model: own.model, effort: effort ?? own.effort, maxUsd };
  return { model, effort: effort ?? own.effort, maxUsd };
}

const EFFORTS: Readonly<Record<Effort, string>> = { low: 'bajo', medium: 'medio', high: 'alto', xhigh: 'muy alto', max: 'máximo' };
export const brainText = (step: StepName): string => `${BRAINS[step].model}, esfuerzo ${EFFORTS[BRAINS[step].effort]}`;
