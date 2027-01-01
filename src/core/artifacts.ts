import { z } from 'zod';
import { file, screenshots, text } from './fields.ts';
import { laterSchema } from './inbox.ts';
import { misuseSchema } from './misuse.ts';
import { omissionsSchema } from './omissions.ts';
import { backingSchema, evidenceSchema, factSchema } from './sources.ts';
import { attackSchema, breachSchema } from './security.ts';

const riskSchema = z.enum(['low', 'medium', 'high']);
export type Risk = z.infer<typeof riskSchema>;

export const questionSchema = z.strictObject({
  id: z.string().regex(/^Q\d+$/),
  /** business y technical van al investigador; architecture, al arquitecto; person, directo a la persona. */
  kind: z.enum(['business', 'technical', 'architecture', 'person']),
  question: text(400),
  context: z.string().max(1500),
  /** Qué cambiaría según la respuesta. */
  why: text(300),
  /** Respuesta recomendada. Obligatoria si la pregunta es para la persona. */
  suggestion: z.string().max(400).nullable(),
  /** La respuesta valdría también para otros pedidos. Sin valor por defecto: completarla borraría aprobaciones. */
  everywhere: z.boolean().optional(),
});
export type Question = z.infer<typeof questionSchema>;

export const specDraftSchema = z.strictObject({
  title: text(100),
  goal: text(1500),
  success: text(300),
  /** Cómo funciona hoy, con el archivo que lo demuestra. */
  today: z.array(z.strictObject({ fact: text(300), file })).max(8),
  requirements: z.array(z.strictObject({ id: z.string().regex(/^R\d+$/), text: text(400) })).min(1).max(20),
  /** Lo que más se olvida. Cada punto exige una respuesta, aunque sea por qué no aplica. */
  omissions: omissionsSchema,
  /** Lo que se decidió sin preguntar. La persona lo lee antes de aprobar. */
  assumptions: z.array(text(300)).max(8),
  outOfScope: z.array(z.string().max(300)).max(10),
  questions: z.array(questionSchema).max(5),
  files: z.array(file).min(1).max(30),
  risk: riskSchema,
});
export type SpecDraft = z.infer<typeof specDraftSchema>;
export const specSchema = specDraftSchema.extend({
  /** Una especificación vieja no tiene `wayBack`. Sin valor por defecto: completarla cambiaría su huella y borraría la aprobación. */
  omissions: omissionsSchema.partial({ wayBack: true }),
  id: z.string().regex(/^S\d{3,}$/),
  request: z.string(),
  /** Todas las preguntas de todas las rondas. */
  questions: z.array(questionSchema),
  round: z.int().min(1),
  /** Decisiones que ya están escritas en los requisitos. */
  integrated: z.array(z.string()),
  /** Por qué falla, si es el arreglo de un error. Sin valor por defecto: completarla borraría aprobaciones. */
  bug: z.string().optional(),
});
export type Spec = z.infer<typeof specSchema>;

const optionSchema = z.strictObject({
  name: text(80),
  summary: text(600),
  value: text(300),
  cost: text(300),
  risk: text(300),
  difficulty: text(300),
  reversibility: text(300),
});
const optionsOf = <T extends z.ZodObject>(option: T) =>
  z.strictObject({ options: z.array(option).min(2).max(3), recommendation: text(600), unconfirmed: z.array(z.string().max(300)).max(8) });
/** Lo que está fuera del código se demuestra con páginas; lo de adentro, con archivos. Una decisión de arquitectura lleva ambos. */
export const researchSchema = optionsOf(optionSchema.extend({ facts: z.array(factSchema).min(2).max(5) }));
export type Research = z.infer<typeof researchSchema>;
export const designSchema = optionsOf(
  optionSchema.extend({
    sources: z.array(z.string().min(1).max(500)).min(1).max(6),
    /** Datos de afuera que hablan de esta opción, por su número en `evidence`. */
    backing: z.array(backingSchema).max(6).default([]),
    /** Servicios, dependencias o procesos que habría que instalar y vigilar. */
    newPieces: z.array(text(120)).max(6),
    /** Qué se rompe primero y cómo se nota. */
    failure: text(300),
    /** Cómo se publica esta opción y cómo se vuelve atrás. */
    release: text(400),
    /** Qué pasa con los datos que ya existen y quién puede ver los nuevos. */
    data: text(400),
    /** Qué ve la persona usuaria si se cae un servicio externo, y cómo se entera quien lo cuida. */
    outage: text(400),
    /** La señal que haría cambiar la decisión. */
    revisit: text(300),
  }),
);
export type Design = z.infer<typeof designSchema>;

export const decisionSchema = z.strictObject({
  id: z.string().regex(/^D\d{3,}$/),
  spec: z.string(),
  question: questionSchema,
  proposal: z.union([designSchema, researchSchema]).nullable(),
  /** Lo que el programa encontró en su página antes de que el arquitecto comparara. */
  evidence: z.array(evidenceSchema).default([]),
  /** Frases que el programa no encontró en su página, con el motivo. Vacío si todas están. */
  unproven: z.array(z.strictObject({ url: z.string(), quote: z.string(), proof: z.enum(['missing', 'closed', 'broken']) })),
  /** Solo la escribe una persona. */
  choice: z.string().nullable(),
  /** La regla que queda para todo el proyecto. null: la persona dijo que solo vale en ese pedido. */
  rule: z.string().nullable().optional(),
  contracts: z.strictObject({ summary: z.string(), commit: z.string().nullable(), rules: z.array(z.string()), unchecked: z.array(z.string()) }).nullable(),
  /** Por qué la persona rechazó los contratos anteriores. */
  correction: z.string().nullable(),
});
export type Decision = z.infer<typeof decisionSchema>;
export const ticketDraftSchema = z.strictObject({
  title: text(100),
  problem: text(1500),
  requirements: z.array(z.string().regex(/^R\d+$/)).min(1),
  criteria: z.array(z.strictObject({ id: z.string().regex(/^C\d+$/), given: text(300), when: text(300), then: text(400) })).min(1).max(9),
  /** Lo que alguien haría mal con este cambio, y qué criterio lo prueba. Un ticket viejo puede no tenerlo. */
  misuse: z.array(misuseSchema).max(6).default([]),
  interfaces: z.array(z.string().max(500)).max(10),
  outOfScope: z.array(z.string().max(300)).max(8),
  files: z.array(file).min(1).max(12),
  profiles: z.array(z.string()).min(1).max(4),
  decisions: z.array(z.string().regex(/^D\d{3,}$/)),
  /** Posición, desde 1, de los tickets de este mismo plan que deben integrarse antes. */
  after: z.array(z.int().min(1)),
  /** Qué pantalla cambia tanto que la persona debe escoger cómo se ve. null: sigue lo que ya existe. */
  newScreen: text(300).nullable(),
  /** De qué tipo es esa pantalla, para darle su guía al diseñador. Una herramienta de trabajo o una página para atraer clientes no lleva. */
  screenKind: z.enum(['datos', 'tienda', 'tramite', 'celular', 'asistente', 'lectura']).nullable().optional(),
  risk: riskSchema,
});
export type TicketDraft = z.infer<typeof ticketDraftSchema>;
export const planSchema = z.strictObject({ tickets: z.array(ticketDraftSchema).min(1).max(8) });

export const ticketSchema = ticketDraftSchema.extend({
  id: z.string().regex(/^T\d{3,}$/),
  spec: z.string(),
  after: z.array(z.string()),
});
export type Ticket = z.infer<typeof ticketSchema>;

export const revisionSchema = z.strictObject({
  ticket: ticketDraftSchema.omit({ after: true, decisions: true, newScreen: true, screenKind: true }),
  question: questionSchema.nullable(),
});

export const testsSchema = z.strictObject({
  summary: text(1000),
  /** Criterios que ya se cumplen antes del cambio y solo hay que proteger. */
  already: z.array(z.string().regex(/^C\d+$/)),
  /** Criterios que no se ven en ninguna pantalla. Los demás de un ticket con pantalla llevan prueba E2E. */
  offScreen: z.array(z.string().regex(/^C\d+$/)),
  later: laterSchema,
});
export const deliverySchema = z.strictObject({
  summary: text(1000),
  doubts: z.array(z.string().max(300)).max(5),
  /** El constructor no edita contratos: los pide y la persona decide. */
  contractChange: z.strictObject({ contract: text(300), reason: text(600), proposal: text(600) }).nullable(),
  /** La salida honesta cuando el ticket no se puede cumplir. Sin ella, un agente tiende a disimularlo. */
  blocked: z.strictObject({ criterion: z.string().regex(/^C\d+$/), reason: text(600) }).nullable(),
  later: laterSchema,
});
export type Delivery = z.infer<typeof deliverySchema>;

export const reportSchema = z.strictObject({
  criteria: z
    .array(
      z.strictObject({
        criterion: z.string(),
        met: z.boolean(),
        evidence: text(600),
        /** `app`: lo comprobó usándola. `code`: solo pudo leerlo. */
        method: z.enum(['app', 'code']),
        screenshots,
      }),
    )
    .min(1),
  findings: z.array(z.strictObject({ criterion: z.string(), problem: text(600), reproduction: text(600), screenshots })).max(10),
  later: laterSchema,
});
export type Report = z.infer<typeof reportSchema>;

export const failureSchema = z.strictObject({
  /** Nombre del control que falló, «QA» o «persona». */
  source: z.string(),
  detail: z.string(),
  commit: z.string(),
});
export type Failure = z.infer<typeof failureSchema>;

export const runSchema = z.strictObject({
  ticket: z.string(),
  base: z.string(),
  /** Cuántas veces se ha intentado este ticket, contando esta. */
  round: z.int().min(1).default(1),
  /** Se detuvo por lo mismo que la vez anterior: insistir solo gasta. Lo destraba una persona. */
  stuck: z.boolean().default(false),
  /** `cut`: la sesión se cortó por algo ajeno al ticket, como el límite del plan. Sigue donde iba. */
  status: z.enum(['ready', 'stopped', 'superseded', 'cut']),
  /** Lo que ya estaba hecho al cortarse. `checked` dice si a `built` ya se le encontró el fallo que está en `failures`. */
  progress: z.strictObject({ tests: z.string(), built: z.string().nullable(), checked: z.boolean() }).nullable().default(null),
  reason: z.string(),
  commit: z.string().nullable(),
  /** Un cambio de contrato va directo al arquitecto, sin que nadie lo reinterprete. */
  contractRequest: z.string().nullable(),
  failures: z.array(failureSchema),
  deliveries: z.array(deliverySchema),
  reports: z.array(reportSchema),
  /** Líneas del cambio que se rompieron a propósito sin que ninguna prueba lo notara. */
  unnoticed: z.array(z.string()).default([]),
  attacks: z.array(attackSchema).default([]),
  breaches: z.array(breachSchema).default([]),
  /** Partes delicadas para la seguridad: por ellas entró el equipo rojo. */
  sensitive: z.array(z.string()).default([]),
  notices: z.array(z.string()).default([]),
  /** Dirección del pull request. */
  pull: z.string().nullable().default(null),
});
export type Run = z.infer<typeof runSchema>;
