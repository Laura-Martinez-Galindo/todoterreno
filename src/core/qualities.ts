import { z } from 'zod';
import { text } from './fields.ts';

/** Una decisión que es de todo el proyecto y no de un pedido. */
export const PROJECT = 'proyecto';

/** Las nueve características de calidad de un producto de software, según ISO/IEC 25010:2023. Ninguna se puede saltar en silencio. */
const KINDS = {
  funcion: 'Hace lo que promete',
  rendimiento: 'Rendimiento',
  compatibilidad: 'Trabaja con otros sistemas',
  uso: 'Fácil de usar',
  confiabilidad: 'Siempre disponible y no pierde datos',
  seguridad: 'Seguridad y privacidad',
  mantenimiento: 'Fácil de cambiar',
  flexibilidad: 'Crece y se instala donde haga falta',
  proteccion: 'No causa daño a las personas',
} as const;
type Kind = keyof typeof KINDS;
const ALL = Object.keys(KINDS) as Kind[];
const kindSchema = z.enum(ALL as [Kind, ...Kind[]]);

const BASIS = { ficha: 'lo dice tu ficha', pedido: 'lo dice tu pedido', norma: 'lo exige una norma: se comprueba al investigar', propuesta: 'número propuesto por el arquitecto: cámbialo si no es así' } as const;

/** Un atributo que se puede medir: sin una situación y un número, «rápido» no sirve para comparar. */
export const qualitySchema = z.strictObject({
  id: z.string().regex(/^A\d+$/),
  kind: kindSchema,
  situation: text(250),
  measure: text(200),
  /** Qué pierde el negocio si no se cumple. */
  why: text(250),
  /** De dónde sale el número. */
  basis: z.enum(['ficha', 'pedido', 'norma', 'propuesta']),
  /** `manda`: si dos chocan, gana este. */
  weight: z.enum(['manda', 'importa']),
});
export type Quality = z.infer<typeof qualitySchema>;

export const qualitiesDraftSchema = z.strictObject({
  qualities: z.array(qualitySchema).min(2).max(8),
  /** Las características que no cambian la arquitectura de este proyecto. */
  leftOut: z.array(z.strictObject({ kind: kindSchema, why: text(200) })).max(9),
  /** Qué atributos tiran para lados contrarios, y cuál gana. */
  tension: text(400),
});

export const architectureSchema = qualitiesDraftSchema.extend({
  /** `pedida`: falta proponer los atributos. `propuesta`: espera a la persona. `aprobada`: falta comparar. `comparada`: ya hay opciones. */
  status: z.enum(['pedida', 'propuesta', 'aprobada', 'comparada', 'no hace falta']),
  /** Lo que la persona pidió cambiar o revisar. */
  reason: z.string().nullable(),
  /** La decisión que vale, o la anterior mientras se revisa. */
  decision: z.string().nullable(),
  qualities: z.array(qualitySchema),
  tension: z.string(),
});
/** Lo que responde quien tiene un proyecto tan pequeño que no vale la pena comparar. */
export const SKIP = 'no hace falta';
export type Architecture = z.infer<typeof architectureSchema>;
export const EMPTY: Architecture = { status: 'pedida', reason: null, decision: null, qualities: [], leftOut: [], tension: '' };

const MOST_FIRST = 3;
export function qualitiesProblem({ qualities, leftOut }: z.infer<typeof qualitiesDraftSchema>): string | null {
  if (new Set(qualities.map(({ id }) => id)).size !== qualities.length) return 'Hay dos atributos con el mismo número';
  const missing = ALL.filter((kind) => !qualities.some((item) => item.kind === kind) && !leftOut.some((item) => item.kind === kind));
  if (missing.length > 0) return `Falta responder por ${missing.join(', ')}: ponlo en \`qualities\` o di en \`leftOut\` por qué no cambia la arquitectura`;
  const first = qualities.filter(({ weight }) => weight === 'manda').length;
  return first === 0 || first > MOST_FIRST ? `Entre uno y ${MOST_FIRST} atributos llevan \`manda\`, y hay ${first}. Si todos mandan, ninguno decide` : null;
}

export const qualityText = ({ id, kind, situation, measure }: Quality): string => `${id} ${KINDS[kind]}: ${situation}. ${measure}`;

const byWeight = (qualities: readonly Quality[], weight: Quality['weight']): string =>
  qualities.filter((item) => item.weight === weight).map((item) => `- **${item.id}. ${KINDS[item.kind]}:** ${item.situation}\n  Se cumple si: ${item.measure} (${BASIS[item.basis]})\n  Por qué importa: ${item.why}`).join('\n') || '- (ninguno)';

/** Lo que la persona lee antes de que nadie compare arquitecturas. */
export const qualitiesText = ({ qualities, leftOut, tension }: Architecture): string =>
  [
    'Lo que tu producto debe cumplir. Con esto se compara cada arquitectura, así que corrige aquí lo que no sea cierto, sobre todo los números.',
    `Lo que manda si algo choca:\n${byWeight(qualities, 'manda')}`,
    `También importa:\n${byWeight(qualities, 'importa')}`,
    `Qué choca con qué: ${tension}`,
    `Lo que no cambia la arquitectura de este proyecto:\n${leftOut.map(({ kind, why }) => `- ${KINDS[kind]}: ${why}`).join('\n') || '- (nada)'}`,
    'La lista de características sale de la norma internacional ISO/IEC 25010:2023, y la forma de medirlas, del método ATAM de la Universidad Carnegie Mellon.\n\nDespués se buscan estudios, normas y casos reales, y ves las arquitecturas comparadas para escoger.',
  ].join('\n\n');

/** Cómo le va a una opción en un atributo. */
export const fitSchema = z.strictObject({
  quality: z.string().regex(/^A\d+$/),
  level: z.enum(['cumple', 'en parte', 'no cumple']),
  why: text(220),
  /** Número del dato en `evidence` que lo respalda, o null si sale del razonamiento. */
  fact: z.int().min(1).nullable(),
});
export const partSchema = z.strictObject({ name: text(80), does: text(200), talksTo: z.array(z.string().max(80)).max(6) });
export const changeSchema = z.strictObject({ ticket: z.string().regex(/^T\d{3,}$/), why: text(300) });

interface Weighed {
  readonly name: string;
  readonly fits?: readonly z.infer<typeof fitSchema>[] | undefined;
  readonly parts?: readonly z.infer<typeof partSchema>[] | undefined;
  readonly changes?: readonly z.infer<typeof changeSchema>[] | undefined;
}

/** Cada opción responde por cada atributo que aprobó la persona. Si todas cumplen todo, la comparación no dice nada. */
export function fitsProblem(options: readonly Weighed[], qualities: readonly Quality[], facts: number, tickets: readonly string[]): string | null {
  for (const option of options) {
    const problem = optionProblem(option, qualities, facts, tickets);
    if (problem !== null) return `«${option.name}» ${problem}`;
  }
  return options.every(({ fits = [] }) => fits.every(({ level }) => level === 'cumple')) ? 'Todas las opciones cumplen todo. Toda arquitectura sacrifica algo: di qué atributo cumple menos cada una' : null;
}

function optionProblem({ fits = [], parts, changes = [] }: Weighed, qualities: readonly Quality[], facts: number, tickets: readonly string[]): string | null {
  const unanswered = qualities.filter(({ id }) => fits.filter(({ quality }) => quality === id).length !== 1).map(({ id }) => id);
  if (unanswered.length > 0) return `debe responder una sola vez en \`fits\` por ${unanswered.join(', ')}`;
  if (parts === undefined || parts.length === 0) return 'no dice en `parts` de qué partes se compone';
  const invented = fits.find(({ fact }) => fact !== null && fact > facts);
  if (invented !== undefined) return `usa el dato ${String(invented.fact)}, y solo hay ${facts}`;
  return changesProblem(changes, tickets);
}

function changesProblem(changes: NonNullable<Weighed['changes']>, tickets: readonly string[]): string | null {
  const unknown = changes.find(({ ticket }) => !tickets.includes(ticket));
  return unknown === undefined ? null : `dice que cambia ${unknown.ticket}, que no está por construir`;
}

/** Revistas, congresos y archivos científicos. */
const STUDIES = /(^|\.)(arxiv\.org|doi\.org|acm\.org|ieee\.org|computer\.org|usenix\.org|springer\.com|sciencedirect\.com|nature\.com|nih\.gov|plos\.org|frontiersin\.org|mdpi\.com|wiley\.com|jmir\.org|peerj\.com|vldb\.org|semanticscholar\.org|biomedcentral\.com|rsna\.org|sei\.cmu\.edu)$/;
/** Quien escribe la norma, no quien la comenta. */
const STANDARDS = /(^|\.)(iso\.org|iec\.ch|nist\.gov|w3\.org|ietf\.org|rfc-editor\.org|owasp\.org|dicomstandard\.org|nema\.org|hl7\.org|pcisecuritystandards\.org|europa\.eu|itu\.int|who\.int)$|(^|\.)gov(\.[a-z]{2})?$|(^|\.)gob\.[a-z]{2}$/;
export type Rank = 'estudio' | 'norma';
export function rankOf(url: string): Rank | null {
  const host = URL.canParse(url) ? new URL(url).hostname : '';
  if (STUDIES.test(host)) return 'estudio';
  return STANDARDS.test(host) ? 'norma' : null;
}
