import { z } from 'zod';
import { text } from './fields.ts';
import { laterSchema } from './inbox.ts';

/** Una regla vale si detecta a quien la rompe y deja trabajar a quien la cumple. El programa prueba ambas cosas. */
const ruleSchema = z.strictObject({
  says: text(300),
  /** Archivo nuevo donde el programa escribe cada ejemplo por un momento. */
  file: z.string().regex(/^(?!.*\.\.)[\w@()[\]-][\w@()[\]./-]*$/),
  breaks: text(3000),
  respects: text(3000),
});
export type Rule = z.infer<typeof ruleSchema>;

export const contractsDraftSchema = z.strictObject({
  summary: text(1000),
  rules: z.array(ruleSchema).max(3),
  /** Partes de la decisión que ningún programa puede comprobar: las cuida una persona. */
  unchecked: z.array(text(300)).max(5),
  later: laterSchema,
});

interface Weighed {
  readonly name: string;
  readonly newPieces: readonly string[];
}

/** Sin una opción que use lo que ya hay, nadie puede saber si lo nuevo hacía falta. En un proyecto nuevo no hay nada que usar. */
export function designProblem(options: readonly Weighed[], fromZero = false): string | null {
  const names = options.map(({ name }) => name.toLowerCase());
  if (new Set(names).size !== names.length) return 'Hay dos opciones con el mismo nombre';
  if (!fromZero && options.every(({ newPieces }) => newPieces.length > 0)) return 'Todas las opciones agregan piezas nuevas. Una debe resolverlo con lo que el proyecto ya tiene, aunque no la recomiendes';
  return null;
}
