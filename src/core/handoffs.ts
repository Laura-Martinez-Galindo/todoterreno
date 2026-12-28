import { z } from 'zod';
import type { Role } from './config.ts';
import {
  decisionSchema, deliverySchema, failureSchema, lessonDraftSchema, noteSchema, optionsSchema, planSchema,
  questionSchema, reportSchema, revisionSchema, specDraftSchema, specSchema, ticketSchema,
} from './artifacts.ts';

const charter = z.string().nullable();
const decisions = z.array(decisionSchema);

interface Step {
  readonly role: Role;
  readonly tools: 'web' | 'read' | 'edit';
  readonly receives: z.ZodObject;
  readonly delivers: z.ZodType;
  readonly artifact: string;
  readonly usedBy: readonly (Role | 'persona' | 'programa')[];
}

/**
 * Qué recibe y qué entrega cada agente. El programa valida ambos lados: un campo de más o de menos detiene el paso.
 * El investigador tiene internet pero no ve el código; los demás ven el código pero no tienen internet.
 */
export const STEPS = {
  spec: {
    role: 'planner', tools: 'read', artifact: 'especificación', usedBy: ['persona', 'architect', 'planner'],
    receives: z.strictObject({
      request: z.string().min(1), charter, previous: specSchema.nullable(), decisions,
      otherSpecs: z.array(z.string()), repeatedFailures: z.array(z.string()),
    }),
    delivers: specDraftSchema,
  },
  research: {
    role: 'researcher', tools: 'web', artifact: 'opciones comparadas', usedBy: ['persona', 'planner'],
    receives: z.strictObject({ question: questionSchema }),
    delivers: optionsSchema,
  },
  design: {
    role: 'architect', tools: 'read', artifact: 'opciones de arquitectura', usedBy: ['persona', 'planner'],
    receives: z.strictObject({ question: questionSchema, spec: specSchema, charter, decisions }),
    delivers: optionsSchema,
  },
  contracts: {
    role: 'architect', tools: 'edit', artifact: 'contratos y reglas', usedBy: ['testAuthor', 'builder', 'persona'],
    receives: z.strictObject({ decision: decisionSchema, spec: specSchema, failure: z.string().nullable() }),
    delivers: noteSchema,
  },
  tickets: {
    role: 'planner', tools: 'read', artifact: 'tickets', usedBy: ['persona', 'testAuthor', 'builder', 'qa'],
    receives: z.strictObject({
      spec: specSchema, decisions, requirements: z.array(z.string()).min(1), profiles: z.array(z.string()),
      repeatedFailures: z.array(z.string()),
    }),
    delivers: planSchema,
  },
  replan: {
    role: 'planner', tools: 'read', artifact: 'ticket corregido', usedBy: ['persona', 'testAuthor', 'builder', 'qa'],
    receives: z.strictObject({ ticket: ticketSchema, spec: specSchema, decisions, reason: z.string(), failures: z.array(failureSchema) }),
    delivers: revisionSchema,
  },
  tests: {
    role: 'testAuthor', tools: 'edit', artifact: 'pruebas de aceptación', usedBy: ['programa', 'qa'],
    receives: z.strictObject({ ticket: ticketSchema, decisions }),
    delivers: noteSchema,
  },
  build: {
    role: 'builder', tools: 'edit', artifact: 'código y nota de entrega', usedBy: ['programa', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, decisions, profile: z.string(), otherProfiles: z.array(z.string()), skills: z.array(z.string()),
      failure: z.string().nullable(),
    }),
    delivers: deliverySchema,
  },
  verify: {
    role: 'qa', tools: 'read', artifact: 'informe con evidencia', usedBy: ['programa', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, decisions, changes: z.string(), results: z.array(z.string()), mode: z.enum(['review', 'attack']),
    }),
    delivers: reportSchema,
  },
  lesson: {
    role: 'testAuthor', tools: 'edit', artifact: 'prueba o regla aprendida', usedBy: ['programa', 'persona'],
    receives: z.strictObject({ id: z.string(), failure: failureSchema, solution: z.string(), rejected: z.string().nullable() }),
    delivers: lessonDraftSchema,
  },
} as const satisfies Record<string, Step>;

export type StepName = keyof typeof STEPS;
export type Input<S extends StepName> = z.infer<(typeof STEPS)[S]['receives']>;
export type Output<S extends StepName> = z.infer<(typeof STEPS)[S]['delivers']>;

/** Convierte la entrada validada en el único texto que ve el agente. */
export function inputText(step: StepName, input: unknown): string {
  const checked: Record<string, unknown> = STEPS[step].receives.parse(input);
  return Object.entries(checked)
    .filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))
    .map(([name, value]) => `## ${name}\n${typeof value === 'string' ? value : JSON.stringify(value, null, 1)}`)
    .join('\n\n');
}
