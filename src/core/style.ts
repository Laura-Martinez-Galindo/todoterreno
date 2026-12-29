import { z } from 'zod';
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
});
export type Style = z.infer<typeof styleSchema>;

export const MAX_STYLE = 8000;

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
