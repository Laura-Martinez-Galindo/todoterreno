import { z } from 'zod';
import { text } from './fields.ts';
import { changeSchema, fitSchema, partSchema } from './qualities.ts';
import { backingSchema, factSchema } from './sources.ts';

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
    /** Solo al comparar la arquitectura de todo el proyecto: las partes, qué tan bien cumple cada atributo y qué tickets planeados habría que corregir. */
    parts: z.array(partSchema).max(8).optional(),
    fits: z.array(fitSchema).max(8).optional(),
    changes: z.array(changeSchema).max(20).optional(),
  }),
);
export type Design = z.infer<typeof designSchema>;
