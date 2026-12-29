import { z } from 'zod';
import { type Report, reportSchema } from './artifacts.ts';
import type { Later } from './inbox.ts';
import { forAgent, type Pending, type State } from './state.ts';

/** Nombre con el que QA responde si la idea sirvió, además de un resultado por requisito. */
const SUCCESS = 'success';

/** Lo que QA encontró al usar todas las partes juntas. */
export const wholeSchema = z.strictObject({
  /** La especificación. */
  id: z.string().regex(/^S\d{3,}$/),
  /** Con qué tickets se comprobó: si se une otro, se comprueba de nuevo. */
  tickets: z.array(z.string()),
  commit: z.string(),
  report: reportSchema.nullable(),
  /** Por qué no se pudo comprobar, o null. */
  problem: z.string().nullable(),
});
export type Whole = z.infer<typeof wholeSchema>;

export const wholeIds = ({ requirements }: State['specs'][number]['spec']): string[] => [...requirements.map(({ id }) => id), SUCCESS];

const ticketsOf = ({ tickets }: State, spec: string): string[] => tickets.filter(({ ticket }) => ticket.spec === spec).map(({ ticket }) => ticket.id);

/** Cada ticket se probó solo. Al unir el último, falta saber si juntos cumplen la idea. Con un solo ticket, ya lo comprobó su QA. */
export function missingWhole(state: State): Pending[] {
  return state.specs.flatMap(({ spec }) => {
    const own = state.tickets.filter(({ ticket }) => ticket.spec === spec.id);
    const covered = new Set(own.filter(({ merged }) => merged).flatMap(({ ticket }) => ticket.requirements));
    if (own.length < 2 || own.some(({ merged }) => !merged) || spec.requirements.some(({ id }) => !covered.has(id))) return [];
    const last = state.wholes.find(({ id }) => id === spec.id);
    const ids = ticketsOf(state, spec.id);
    return last !== undefined && ids.every((id) => last.tickets.includes(id)) ? [] : [forAgent(`Comprobar la idea completa: ${spec.title}`, { kind: 'whole', spec: spec.id })];
  });
}

const unmet = ({ criteria }: Report): Report['criteria'] => criteria.filter(({ met }) => !met);

/** Lo que no se cumplió, listo para que la persona decida si se planea. */
export function wholeNotes({ id, report, problem }: Whole): Later[] {
  if (report === null) return [{ title: `No se pudo comprobar ${id} completa`, why: (problem ?? '').slice(0, 400), file: null }];
  return [
    ...unmet(report).map(({ criterion, evidence }) => ({ title: criterion === SUCCESS ? `${id} todavía no logra lo que buscaba` : `${id} no cumple ${criterion} con todo unido`, why: evidence.slice(0, 400), file: null })),
    ...report.findings.map(({ problem: found, reproduction }) => ({ title: found.slice(0, 100), why: `${found}\nCómo repetirlo: ${reproduction}`.slice(0, 400), file: null })),
  ];
}

/** Una línea para la persona. */
export function wholeText(whole: Whole): string {
  const { id, report } = whole;
  const bad = wholeNotes(whole);
  if (bad.length > 0) return `⚠️ ${id}, con todo unido: ${bad.map(({ title }) => title).join('. ')}`;
  return `${id}, con todo unido, cumple: ${report?.criteria.find(({ criterion }) => criterion === SUCCESS)?.evidence ?? ''}`;
}
