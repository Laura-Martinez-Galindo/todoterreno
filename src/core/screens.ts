import { z } from 'zod';
import { askedSchema } from './corrections.ts';
import { text } from './fields.ts';
import { inspirationsSchema } from './looks.ts';
import { evidenceSchema } from './sources.ts';

/** Carpeta de la copia de trabajo donde el diseñador deja las propuestas. Nunca llega al proyecto. */
export const PROPOSALS = 'pantallas-propuestas';

export const screensDraftSchema = z.strictObject({
  options: z
    .array(
      z.strictObject({
        file: z.enum(['1.html', '2.html', '3.html']),
        name: text(60),
        /** Qué pone primero esta opción y por qué. */
        idea: text(300),
        /** Cómo se ve y de qué parte del oficio sale. Solo cuando todavía no hay un estilo aprobado. */
        look: text(300).optional(),
        better: text(200),
        worse: text(200),
      }),
    )
    .length(3),
  recommendation: text(400),
});

/** Propuestas de pantalla de un ticket. Solo la persona escribe `choice`, `note` y `correction`. */
export const screensSchema = screensDraftSchema.extend({
  id: z.string().regex(/^T\d{3,}$/),
  choice: z.enum(['1.html', '2.html', '3.html']).nullable(),
  /** Un ajuste a la opción elegida. */
  note: z.string(),
  /** Qué cambiar en todas. Pide propuestas nuevas. */
  correction: z.string().nullable(),
  asked: askedSchema,
  /** Lo que encontró el investigador sobre las pantallas reales del oficio. */
  references: z.array(evidenceSchema).optional(),
  /** Páginas que el diseñador miró. */
  looks: inspirationsSchema.optional(),
  /** Se dibujaron porque la persona pidió otro estilo: la escogida reemplaza al anterior. */
  restyle: z.boolean().optional(),
});
export type Screens = z.infer<typeof screensSchema>;

const MAX_HTML = 30_000;

/** Una propuesta se abre sin internet ni otros archivos: así se ve igual hoy y en un año, y no puede llamar a nadie. */
export function htmlProblem(html: string): string | null {
  if (html.length > MAX_HTML) return `ocupa ${html.length} caracteres y el tope es ${MAX_HTML}`;
  if (!/<meta[^>]+name=["']?viewport/i.test(html)) return 'le falta la etiqueta viewport, así que no se adapta al celular';
  if (/(?:src|href|action)\s*=\s*["']?(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\/|@import/i.test(html)) return 'carga algo de internet. Pon todo dentro del archivo';
  if (/<(?:script|link)[^>]+(?:src|href)\s*=/i.test(html)) return 'depende de otro archivo. Pon todo dentro';
  if (!/otros estados/i.test(html)) return 'no separa los ejemplos vacíos y de error bajo el título «Otros estados». Sin él, parecen parte de la pantalla';
  return null;
}

/** Dónde quedó cada texto visible, en píxeles. */
export type Places = Readonly<Record<string, readonly [x: number, y: number]>>;

const NEAR = 40;
const SAME = 0.6;

/** Tres versiones del mismo dibujo con otros colores no dan nada que escoger: se comparan los textos que quedaron en el mismo sitio. */
export function alikeProblem(pages: readonly { readonly name: string; readonly places: Places }[]): string | null {
  for (const [index, one] of pages.entries()) {
    for (const other of pages.slice(index + 1)) {
      const shared = Object.keys(one.places).filter((key) => key in other.places);
      const still = shared.filter((key) => {
        const [[x1, y1], [x2, y2]] = [one.places[key] ?? [0, 0], other.places[key] ?? [0, 0]];
        return Math.abs(x1 - x2) < NEAR && Math.abs(y1 - y2) < NEAR;
      });
      if (shared.length > 2 && still.length / shared.length > SAME) return `${one.name} y ${other.name} son casi iguales: ${still.length} de ${shared.length} textos están en el mismo sitio. Cambia qué va primero y cómo se recorre, no solo los colores`;
    }
  }
  return null;
}

/** «2» elige; «2, con el botón arriba» elige con un ajuste; otro texto pide propuestas nuevas. */
export function screenAnswer(reply: string): { readonly choice: Screens['choice']; readonly note: string } | { readonly correction: string } {
  const picked = /^([123])(?:[\s,.:;-]+(.*))?$/s.exec(reply.trim());
  return picked === null ? { correction: reply.trim() } : { choice: `${picked[1] ?? ''}.html` as Screens['choice'], note: (picked[2] ?? '').trim() };
}

const sourcesText = (references: Screens['references'] = []): string[] => (references.length === 0 ? [] : [`En qué se basó:\n${references.map(({ claim, url }) => `- ${claim} (${url})`).join('\n')}`]);

export const screensText = ({ options, recommendation, references }: Screens, page: string): string =>
  [
    `Ábrelas aquí, juntas y en tamaño celular y computador: ${page}`,
    ...options.map(({ name, idea, look, better, worse }, index) => `${index + 1}. ${name}: ${idea}${look === undefined ? '' : `\n   Cómo se ve: ${look}`}\n   A favor: ${better}\n   En contra: ${worse}`),
    `Recomendación: ${recommendation}`,
    ...sourcesText(references),
  ].join('\n\n');
