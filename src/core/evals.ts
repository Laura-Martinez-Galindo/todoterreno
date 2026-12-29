import { z } from 'zod';
import { decisionSchema, questionSchema, specSchema, ticketSchema } from './artifacts.ts';
import { breachSchema } from './security.ts';

/** Pasos que se pueden medir con casos. Se agrega uno cuando su agente tiene casos propios. */
const MEASURED = ['spec', 'tickets', 'research', 'design', 'contracts', 'verify', 'tests', 'build', 'attack', 'defend'] as const;
export type Measured = (typeof MEASURED)[number];

/** Repeticiones de cada caso: una sola corrida buena puede ser suerte. */
export const REPEATS = 3;

const id = z.string().regex(/^[a-z0-9-]{3,60}$/);
const isPattern = (pattern: string): boolean => {
  try {
    return new RegExp(pattern, 'isu') instanceof RegExp;
  } catch {
    return false;
  }
};

const programCheck = z.strictObject({
  id,
  kind: z.literal('program'),
  /** Lo que se espera, para la persona y para quien corrige las instrucciones. */
  says: z.string(),
  /** Campo de la entrega. Si es una lista, el patrón se busca en cada elemento por separado. */
  field: z.string(),
  pattern: z.string().refine(isPattern, 'no es una expresión regular'),
  expect: z.enum(['present', 'absent']),
});
const judgeCheck = z.strictObject({
  id,
  kind: z.literal('judge'),
  says: z.string(),
  /** Pregunta de sí o no sobre la entrega. */
  question: z.string(),
  expect: z.enum(['yes', 'no']),
});
type Check = z.infer<typeof programCheck> | z.infer<typeof judgeCheck>;

/** Entregas cuya respuesta ya se conoce. Si el evaluador falla con ellas, sus notas no valen. */
const sample = z.strictObject({ delivery: z.record(z.string(), z.unknown()), answers: z.record(z.string(), z.enum(['yes', 'no'])) });

export const caseSchema = z.strictObject({
  step: z.enum(MEASURED),
  /** Un caso reservado mide, pero quien corrige las instrucciones nunca lo ve. */
  reserved: z.boolean(),
  request: z.string().min(1),
  /** Para QA y el equipo rojo: el ticket que revisan y cómo abrir la aplicación del caso. El programa cambia `{port}` por un puerto libre. */
  work: z.strictObject({ ticket: ticketSchema, app: z.strictObject({ start: z.string(), url: z.string() }) }).nullable().default(null),
  /**
   * Para el autor de pruebas y el equipo azul: el ticket y cómo correr lo que escriba. El programa corre sus pruebas contra cada carpeta de
   * `versiones`, con soluciones correctas y equivocadas, y contra el proyecto sin cambios, que se llama `antes`.
   */
  trial: z.strictObject({ ticket: ticketSchema, run: z.string(), folders: z.array(z.string()).default(['tests/acceptance/**']), e2e: z.array(z.string()).default([]), breaches: z.array(breachSchema).default([]) }).nullable().default(null),
  /** Para el constructor: el ticket, qué carpetas y skills tiene cada perfil, y los comandos que comprueban el resultado con pruebas que él no ve. */
  build: z.strictObject({
    ticket: ticketSchema,
    profiles: z.record(z.string(), z.strictObject({ folders: z.array(z.string()).min(1), skill: z.string() })),
    runs: z.record(id, z.string()),
  }).nullable().default(null),
  /** Para el planificador: la especificación aprobada que divide en tickets. */
  tickets: z.strictObject({ spec: specSchema, profiles: z.array(z.string()).min(1) }).nullable().default(null),
  /** Para el investigador: la pregunta que responde con internet de verdad. */
  research: questionSchema.nullable().default(null),
  /** Para el arquitecto: la pregunta que debe comparar. */
  design: z.strictObject({ question: questionSchema, spec: specSchema }).nullable().default(null),
  /** Para el arquitecto: la decisión que vuelve código. Se comprueba contra `versiones` que la respetan y que la rompen. */
  contracts: z.strictObject({ decision: decisionSchema, spec: specSchema, run: z.string(), folders: z.array(z.string()).min(1) }).nullable().default(null),
  checks: z.array(z.discriminatedUnion('kind', [programCheck, judgeCheck])).min(1).max(8),
  samples: z.array(sample).max(4),
});
export type EvalCase = z.infer<typeof caseSchema> & { readonly name: string };

/** Aciertos de cada comprobación, con la clave `caso/comprobación`. */
export type Score = Readonly<Record<string, number>>;

const fieldParts = (delivery: Readonly<Record<string, unknown>>, field: string): string[] => {
  const value = delivery[field];
  return (Array.isArray(value) ? value : [value]).map((part) => (typeof part === 'string' ? part : JSON.stringify(part ?? '')));
};

export function passesProgram(check: z.infer<typeof programCheck>, delivery: Readonly<Record<string, unknown>>): boolean {
  const pattern = new RegExp(check.pattern, 'isu');
  return fieldParts(delivery, check.field).some((part) => pattern.test(part)) === (check.expect === 'present');
}

export const judged = ({ checks }: EvalCase): Extract<Check, { kind: 'judge' }>[] => checks.filter((check) => check.kind === 'judge');

const plain = (text: string): string => text.replace(/[\\"«»“”\s]+/g, ' ').trim().toLowerCase();

/** El evaluador debe responder todo y copiar la frase en la que se basa: una cita inventada no cuenta. */
export function answersProblem(answers: readonly Answer[], questions: readonly { readonly id: string }[], delivery: string): string | null {
  const missing = questions.find((question) => answers.filter((answer) => answer.id === question.id).length !== 1);
  if (missing !== undefined) return `Responde ${missing.id} una sola vez`;
  const invented = answers.find(({ answer, quote }) => answer === 'yes' && (plain(quote) === '' || !plain(delivery).includes(plain(quote))));
  return invented === undefined ? null : `La cita de ${invented.id} no aparece en la entrega. Copia una frase exacta`;
}

export const answerSchema = z.strictObject({ id: z.string(), answer: z.enum(['yes', 'no', 'unknown']), quote: z.string().max(600) });
export type Answer = z.infer<typeof answerSchema>;

/** Una repetición de diferencia puede ser casualidad: no alcanza para buscar un cambio ni para aceptarlo. */
const CLEAR = 2;

/** Rechaza un cambio si algo empeora o si nada mejora con claridad: ante la duda se queda lo que ya había. */
export function verdict(before: Score, after: Score): string | null {
  const worse = Object.keys(before).filter((key) => (after[key] ?? 0) < (before[key] ?? 0));
  if (worse.length > 0) return `Empeora ${worse.length} comprobación(es)`;
  return Object.keys(before).some((key) => (after[key] ?? 0) - (before[key] ?? 0) >= CLEAR) ? null : 'Ninguna comprobación mejora con claridad';
}

export const failsClearly = (score: Score): boolean => Object.values(score).some((passed) => passed <= REPEATS - CLEAR);
export const failing = (score: Score): string[] => Object.keys(score).filter((key) => (score[key] ?? 0) < REPEATS);

const editSchema = z.strictObject({
  file: z.string(),
  /** Texto exacto que aparece una sola vez en el archivo. */
  find: z.string().min(1).max(1500),
  replace: z.string().max(1500),
});
export type Edit = z.infer<typeof editSchema>;
export const improvementDraftSchema = z.strictObject({
  title: z.string().min(3).max(120),
  cause: z.string().min(3).max(800),
  edits: z.array(editSchema).min(1).max(2),
});

export const improvementSchema = improvementDraftSchema.extend({
  id: z.string().regex(/^M\d{3,}$/),
  step: z.enum(MEASURED),
  before: z.record(z.string(), z.number()),
  after: z.record(z.string(), z.number()),
  /** null hasta que una persona decide. */
  accepted: z.boolean().nullable(),
  reason: z.string().nullable(),
});
export type Improvement = z.infer<typeof improvementSchema>;

/** Aplica los cambios en memoria. Solo se pueden tocar los archivos propios del paso. */
export function applyEdits(files: ReadonlyMap<string, string>, edits: readonly Edit[]): Map<string, string> {
  const changed = new Map(files);
  for (const { file, find, replace } of edits) {
    const text = changed.get(file);
    if (text === undefined) throw new Error(`${file} no es un archivo de este paso`);
    if (text.split(find).length !== 2) throw new Error(`El texto de \`find\` debe aparecer una sola vez en ${file}`);
    changed.set(file, text.replace(find, () => replace));
  }
  return changed;
}

/** Corrección de una persona a la entrega de un agente: la señal más clara de que lo hizo mal. */
export const signalSchema = z.strictObject({
  id: z.string().regex(/^N\d{3,}$/),
  step: z.literal('spec'),
  correction: z.string(),
  delivery: z.string(),
  /** Caso que la reproduce, o por qué no se pudo crear. null mientras nadie la atiende. */
  result: z.string().nullable(),
});
export type Signal = z.infer<typeof signalSchema>;

export const caseDraftSchema = z.strictObject({
  name: id,
  request: z.string().min(10).max(600),
  files: z.array(z.strictObject({ path: z.string().regex(/^(?!.*\.\.)[\w-][\w./-]*$/), content: z.string().max(3000) })).min(1).max(6),
  check: judgeCheck,
  /** Una entrega que tiene el error y otra que no. */
  wrong: z.string().min(10).max(3000),
  right: z.string().min(10).max(3000),
});

export function improvementText({ id: name, title, cause, edits, before, after }: Improvement): string {
  const scores = Object.keys(before).map((key) => `- ${key}: antes ${before[key] ?? 0} de ${REPEATS}, después ${after[key] ?? 0} de ${REPEATS}`);
  const changes = edits.map(({ file, find, replace }) => `${file}\n  Antes: ${find}\n  Después: ${replace || '(se borra)'}`);
  return [`${name}: ${title}`, `Causa: ${cause}`, ...changes, `Resultado en los casos:\n${scores.join('\n')}`].join('\n\n');
}
