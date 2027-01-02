import { z } from 'zod';
import { askedSchema } from './corrections.ts';
import { changedLines } from './diff.ts';
import { text } from './fields.ts';

/** Nombre con que la persona aprueba el estilo y con que se guarda su rama. */
export const STYLE = 'ESTILO';

export const styleDraftSchema = z.strictObject({ summary: text(600) });

/** El estilo del proyecto, propuesto a partir de la primera pantalla que escogió la persona. */
export const styleSchema = styleDraftSchema.extend({
  ticket: z.string(),
  commit: z.string(),
  /** Qué pidió cambiar la persona. */
  correction: z.string().nullable(),
  asked: askedSchema,
  /** La persona pidió otro estilo: el siguiente no parte de este. */
  fresh: z.boolean().optional(),
});
export type Style = z.infer<typeof styleSchema>;

export const MAX_STYLE = 8000;

/** Una escala corta y con saltos claros es lo que comparten las guías de Apple, Google, Microsoft, IBM y Atlassian. */
export function scaleProblem(spacing: readonly number[], letters: readonly number[]): string | null {
  const loose = spacing.filter((value) => value % 4 !== 0 && value !== 2 && value !== 6);
  if (loose.length > 0) return `los espacios ${loose.join(', ')} se salen de la escala de múltiplos de 4`;
  const sizes = new Set(letters);
  return sizes.size < 3 || sizes.size > 5 ? `tiene ${sizes.size} tamaños de letra en píxeles o rem, y deben ser entre tres y cinco para que se note qué es más importante` : null;
}

const long = (hex: string): string => (hex.length < 6 ? hex.replace(/./g, '$&$&') : hex).toLowerCase().slice(0, 6);
const hexes = (content: string): string[] => [...content.matchAll(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b/gi)].map(([, hex = '']) => long(hex));
const SCREEN_FILE = /\.(css|scss|sass|less|tsx|jsx|vue|svelte|astro|html)$/;

/** Colores escritos a mano en una pantalla que no están en DESIGN.md. No bloquea: un dibujo puede necesitarlos. */
export function strangeColors(diff: string, style: string | null): string[] {
  if (style === null) return [];
  const known = new Set([...hexes(style), 'ffffff', '000000']);
  const found = changedLines(diff).filter(({ added, file }) => added && SCREEN_FILE.test(file)).flatMap(({ file, line, text: content }) => hexes(content.replace(/href=["'][^"']*/g, '')).filter((hex) => !known.has(hex)).map((hex) => `#${hex} en ${file}:${line}`));
  return found.length === 0 ? [] : [`Colores que no son del estilo del proyecto: ${found.slice(0, 5).join(', ')}`];
}

const TELLS: readonly (readonly [RegExp, string])[] = [
  [/background-clip:\s*text/i, 'texto con degradado'],
  [/<(h[1-6]|button|summary|th|label)[^>]*>\s*\p{Extended_Pictographic}/iu, 'emojis como iconos'],
  [/linear-gradient\([^)]*(#(6366f1|8b5cf6|a855f7|7c3aed|4f46e5|667eea|764ba2)|purple|violet|indigo)/i, 'degradado morado'],
];
const labels = (html: string): number => (html.match(/text-transform:\s*uppercase/gi) ?? []).length;

/** Señales de pantalla hecha con plantilla. Puede equivocarse: sirve para devolver un dibujo una vez, nunca para bloquear. */
export const tells = (html: string): string[] => [
  ...TELLS.filter(([pattern]) => pattern.test(html)).map(([, name]) => name),
  ...(labels(html) > 1 ? ['varias etiquetas en mayúsculas'] : []),
];
