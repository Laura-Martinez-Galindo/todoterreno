import { z } from 'zod';
import { PLATFORMS } from './apps.ts';
import type { Role } from './config.ts';
import { EVALUATOR } from './evaluator.ts';
import { decisionSchema, deliverySchema, failureSchema, planSchema, questionSchema, reportSchema, revisionSchema, specDraftSchema, specSchema, testsSchema, ticketSchema } from './artifacts.ts';
import { diagnosisSchema } from './diagnosis.ts';
import { lessonDraftSchema } from './lessons.ts';
import { contractsDraftSchema } from './design.ts';
import { screensDraftSchema } from './screens.ts';
import { critiqueSchema, referencesSchema } from './looks.ts';
import { auditSchema } from './audit.ts';
import { pipelineDraftSchema, releaseConfigSchema } from './release.ts';
import { equipSchema } from './equip.ts';
import { designSchema, researchSchema } from './proposals.ts';
import { qualitiesDraftSchema, qualitySchema } from './qualities.ts';
import { evidenceDraftSchema, evidenceSchema } from './sources.ts';
import { styleDraftSchema } from './style.ts';
import { attackReportSchema, breachSchema, defenseSchema } from './security.ts';

const charter = z.string().nullable();
const decisions = z.array(decisionSchema);
/** Falta si se usa en un navegador. */
const platform = z.enum(PLATFORMS).optional();
/** Dónde puede escribir. Un `!` al comienzo significa que ahí no. */
const folders = z.array(z.string()).min(1);

/** El HTML que escogió la persona, con su ajuste al comienzo. null si el ticket no cambia una pantalla. */
const chosenScreen = z.string().nullable();
/** DESIGN.md. Solo llega a quien hace una pantalla. */
const style = z.string().nullable();
/** Tecnologías del proyecto con su versión, leídas por el programa. */
const stack = z.array(z.string());
/** Sitio oficial de cada librería instalada. */
const sites = z.array(z.string());
/** Lo que la persona aprobó que el producto debe cumplir. Solo llega al comparar la arquitectura de todo el proyecto. */
const qualities = z.array(qualitySchema);
/** Lo que ya se decidió para todo el proyecto: una tecnología se busca para esa arquitectura. */
const decided = z.array(z.string());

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
      /** Decisiones de otras especificaciones que siguen valiendo. */
      standing: z.array(z.string()),
      /** Lo que el programa ya le pregunta a la persona. */
      asked: z.array(z.string()),
    }),
    delivers: specDraftSchema,
  },
  research: {
    role: 'researcher', tools: 'web', artifact: 'opciones comparadas', usedBy: ['persona', 'planner'],
    receives: z.strictObject({ question: questionSchema, charter, stack, sites, decided }),
    delivers: researchSchema,
  },
  evidence: {
    role: 'researcher', tools: 'web', artifact: 'datos para una decisión de arquitectura', usedBy: ['architect', 'persona'],
    receives: z.strictObject({ question: questionSchema, charter, stack, sites, decided, qualities }),
    delivers: evidenceDraftSchema,
  },
  references: {
    role: 'researcher', tools: 'web', artifact: 'referencias para el diseño', usedBy: ['designer', 'persona'],
    receives: z.strictObject({ screen: z.string(), charter }),
    delivers: referencesSchema,
  },
  equip: {
    role: 'researcher', tools: 'web', artifact: 'conocimiento del negocio y de la tecnología', usedBy: ['persona', 'programa'],
    receives: z.strictObject({ charter: z.string(), stack, sites, decided, known: z.array(z.string()) }),
    delivers: equipSchema,
  },
  qualities: {
    role: 'architect', tools: 'read', artifact: 'atributos de calidad', usedBy: ['persona', 'researcher', 'architect'],
    receives: z.strictObject({ charter, stack, works: z.array(z.string()), standing: z.array(z.string()), previous: qualities, correction: z.string().nullable() }),
    delivers: qualitiesDraftSchema,
  },
  design: {
    role: 'architect', tools: 'read', artifact: 'opciones de arquitectura', usedBy: ['persona', 'planner'],
    receives: z.strictObject({ question: questionSchema, spec: specSchema.nullable(), charter, stack, decisions, qualities,
      /** Lo que se va a construir, cuando la pregunta es de todo el proyecto. */
      works: z.array(z.string()),
      /** Datos de internet que el programa ya comprobó, numerados. El arquitecto no navega. */
      evidence: z.array(z.strictObject({ number: z.int(), ...evidenceSchema.shape })) }),
    delivers: designSchema,
  },
  contracts: {
    role: 'architect', tools: 'edit', artifact: 'contratos y reglas', usedBy: ['testAuthor', 'builder', 'persona'],
    receives: z.strictObject({ decision: decisionSchema, spec: specSchema.nullable(), failure: z.string().nullable(), folders }),
    delivers: contractsDraftSchema,
  },
  tickets: {
    role: 'planner', tools: 'read', artifact: 'tickets', usedBy: ['persona', 'testAuthor', 'builder', 'qa'],
    receives: z.strictObject({ spec: specSchema, decisions, requirements: z.array(z.string()).min(1), profiles: z.array(z.string()), repeatedFailures: z.array(z.string()) }),
    delivers: planSchema,
  },
  replan: {
    role: 'planner', tools: 'read', artifact: 'ticket corregido', usedBy: ['persona', 'testAuthor', 'builder', 'qa'],
    receives: z.strictObject({ ticket: ticketSchema, spec: specSchema, decisions, reason: z.string(), failures: z.array(failureSchema) }),
    delivers: revisionSchema,
  },
  diagnose: {
    role: 'planner', tools: 'read', artifact: 'causa de un error y su arreglo', usedBy: ['persona', 'testAuthor', 'builder', 'qa'],
    receives: z.strictObject({ request: z.string().min(1), charter, standing: z.array(z.string()), profiles: z.array(z.string()) }),
    delivers: diagnosisSchema,
  },
  tests: {
    role: 'testAuthor', tools: 'edit', artifact: 'pruebas de aceptación', usedBy: ['programa', 'qa'],
    receives: z.strictObject({ ticket: ticketSchema, decisions, folders, e2e: z.array(z.string()),
      /** Cómo empieza el nombre de una prueba en este lenguaje. */
      names: z.string(),
      platform,
      /** Con esto las corre el programa. */
      command: z.string() }),
    delivers: testsSchema,
  },
  style: {
    role: 'designer', tools: 'edit', artifact: 'estilo del proyecto', usedBy: ['persona', 'designer', 'builder'],
    receives: z.strictObject({ charter, screen: z.string(), correction: z.string().nullable(), folders }),
    delivers: styleDraftSchema,
  },
  screens: {
    role: 'designer', tools: 'edit', artifact: 'tres pantallas para escoger', usedBy: ['persona', 'designer', 'builder', 'qa'],
    receives: z.strictObject({ ticket: ticketSchema, decisions, charter, correction: z.string().nullable(), folders, style,
      /** Solo cuando hay que escoger el estilo: letras disponibles y cómo son las pantallas reales del oficio. */
      fonts: z.array(z.string()), references: z.array(evidenceSchema),
      /** Fotos de las referencias, ya en la copia de trabajo, con qué tomar de cada una. */
      looks: z.array(z.string()),
      /** El estilo que la persona ya no quiere, y por qué. */
      rejected: z.string().nullable() }),
    delivers: screensDraftSchema,
  },
  critique: {
    role: 'designer', tools: 'read', artifact: 'revisión de las pantallas abiertas', usedBy: ['designer'],
    receives: z.strictObject({ need: z.string(), charter, style, correction: z.string().nullable(), pictures: z.array(z.string()).min(1) }),
    delivers: critiqueSchema,
  },
  build: {
    role: 'builder', tools: 'edit', artifact: 'código y nota de entrega', usedBy: ['programa', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, decisions, profile: z.string(), skills: z.array(z.string()),
      failure: z.string().nullable(), folders, screen: chosenScreen, style,
      /** Documentación de las librerías instaladas, dentro de la copia de trabajo. */
      docs: z.array(z.string()),
    }),
    delivers: deliverySchema,
  },
  verify: {
    role: 'qa', tools: 'read', artifact: 'informe con evidencia', usedBy: ['programa', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, decisions, changes: z.string(), results: z.array(z.string()), screen: chosenScreen,
      /** Dirección de la aplicación abierta, o null si solo se puede leer el código. */
      app: z.string().nullable(),
    }),
    delivers: reportSchema,
  },
  whole: {
    role: 'qa', tools: 'read', artifact: 'informe de la idea completa', usedBy: ['programa', 'persona'],
    receives: z.strictObject({ spec: specSchema, tickets: z.array(z.string()).min(1), decisions, app: z.string().nullable() }),
    delivers: reportSchema,
  },
  audit: {
    role: 'red', tools: 'read', artifact: 'revisión de seguridad del código', usedBy: ['programa', 'blue', 'persona'],
    receives: z.strictObject({ ticket: ticketSchema, decisions, charter, changes: z.string(), sensitive: z.array(z.string()), previous: z.array(breachSchema) }),
    delivers: auditSchema,
  },
  attack: {
    role: 'red', tools: 'read', artifact: 'ataques intentados', usedBy: ['programa', 'blue', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, decisions, changes: z.string(), sensitive: z.array(z.string()),
      /** Lo que ya funcionó en una versión anterior: se repite primero. */
      previous: z.array(breachSchema), app: z.string().nullable(),
    }),
    delivers: attackReportSchema,
  },
  defend: {
    role: 'blue', tools: 'edit', artifact: 'defensa y prueba del ataque', usedBy: ['programa', 'builder', 'persona'],
    receives: z.strictObject({
      ticket: ticketSchema, breaches: z.array(breachSchema).min(1), folders, names: z.string(),
      /** Salieron de leer el código: hay que confirmarlas con una prueba. */
      suspected: z.boolean(),
    }),
    delivers: defenseSchema,
  },
  pipeline: {
    role: 'releaser', tools: 'edit', artifact: 'controles en GitHub y publicación', usedBy: ['programa', 'persona'],
    receives: z.strictObject({ charter, stack, decisions,
      /** Comandos que deben correr en cada pull request. */
      commands: z.array(z.string()).min(1),
      release: releaseConfigSchema, correction: z.string().nullable(), folders,
    }),
    delivers: pipelineDraftSchema,
  },
  lesson: {
    role: 'testAuthor', tools: 'edit', artifact: 'prueba o regla aprendida', usedBy: ['programa', 'persona'],
    receives: z.strictObject({ id: z.string(), failure: failureSchema, solution: z.string(), rejected: z.string().nullable(), folders }),
    delivers: lessonDraftSchema,
  },
  ...EVALUATOR,
} as const satisfies Record<string, Step>;

export type StepName = keyof typeof STEPS;

/** La entrega no cumplió el formato o los controles, ni siquiera al devolverla. Un corte de sesión o de saldo no es esto. */
export class InvalidDelivery extends Error {}
export type Input<S extends StepName> = z.infer<(typeof STEPS)[S]['receives']>;
export type Output<S extends StepName> = z.infer<(typeof STEPS)[S]['delivers']>;
