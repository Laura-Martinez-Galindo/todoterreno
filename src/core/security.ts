import { z } from 'zod';
import { file, screenshots, text } from './fields.ts';
import { laterSchema } from './inbox.ts';

/** Lo que un equipo rojo siempre intenta. Una sesión no puede terminar sin decir qué pasó con cada una. */
export const ATTACKS = ['permisos', 'entradas', 'negocio', 'fugas', 'fallos'] as const;
export const attackSchema = z.strictObject({
  category: z.enum(ATTACKS),
  /** Qué ganaría quien ataca. */
  goal: text(300),
  steps: text(900),
  result: z.enum(['broke', 'resisted', 'untested']),
  /** Lo que ocurrió, o por qué no se pudo intentar. */
  evidence: text(600),
  screenshots,
});
export type Attack = z.infer<typeof attackSchema>;
export const attackReportSchema = z.strictObject({ attacks: z.array(attackSchema).min(ATTACKS.length).max(15) });
/** Un ataque que funcionó. El número lo pone el programa y da nombre a su prueba. */
export const breachSchema = attackSchema.extend({ id: z.string().regex(/^A\d+$/) });
export type Breach = z.infer<typeof breachSchema>;

export const defenseSchema = z.strictObject({
  defenses: z
    .array(
      z.strictObject({
        breach: z.string().regex(/^A\d+$/),
        /** Por qué se pudo, no dónde se vio. */
        cause: text(400),
        defense: text(600),
        /** Archivos con el mismo hueco por otro camino. */
        siblings: z.array(file).max(8),
      }),
    ),
  /** Sospechas que el código ya impide, con el archivo que lo demuestra. Un ataque que funcionó no se puede descartar. */
  refuted: z.array(z.strictObject({ breach: z.string().regex(/^A\d+$/), why: text(400), file })).default([]),
  later: laterSchema,
});
export type Defense = z.infer<typeof defenseSchema>['defenses'][number];
