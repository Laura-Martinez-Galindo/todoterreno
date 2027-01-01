import type { Decision, Spec, Ticket } from './artifacts.ts';
import type { Design } from './proposals.ts';
import { qualityText } from './qualities.ts';
import type { StepName } from './handoffs.ts';

type Fields = Readonly<Record<string, unknown>>;

type Option = Pick<Design['options'][number], 'name' | 'summary'> & Partial<Pick<Design['options'][number], 'release' | 'data' | 'outage' | 'parts'>>;

/** Si la persona respondió con sus palabras, la recomendación dice de qué se hablaba. */
function chosenDetail(proposal: Decision['proposal'], choice: string): Fields {
  if (proposal === null) return {};
  const options: readonly Option[] = proposal.options;
  const chosen = options.find(({ name }) => choice.startsWith(name));
  if (chosen === undefined) return { detail: proposal.recommendation };
  const { summary, release, data, outage, parts } = chosen;
  return { detail: choice.includes(summary) ? undefined : summary, parts, release, data, outage };
}

/** De cada decisión, lo que se escogió. Las opciones descartadas y sus fuentes ya no le sirven a nadie más que a la persona. */
function decided({ id, question, proposal, choice, contracts, qualities }: Decision): Fields {
  return {
    id, question: question.question, choice, ...chosenDetail(proposal, choice ?? ''), must: qualities?.map(qualityText),
    contracts: contracts === null ? undefined : { summary: contracts.summary, rules: contracts.rules, unchecked: contracts.unchecked },
  };
}

/** Lo que ya está escrito en los requisitos, o solo le sirve al programa, no vuelve a viajar. */
const LEFT_OUT: ReadonlySet<string> = new Set<keyof Spec>(['request', 'questions', 'round', 'integrated']);
const specBrief = (spec: Spec): Fields => Object.fromEntries(Object.entries(spec).filter(([name]) => !LEFT_OUT.has(name)));

/** Quien construye o comprueba no necesita cómo se planeó el ticket. */
function ticketBrief({ id, title, problem, criteria, misuse, interfaces, outOfScope, files }: Ticket): Fields {
  return {
    id, title, problem, criteria, interfaces, outOfScope, files,
    misuse: misuse.filter(({ criterion }) => criterion !== null).map(({ kind, criterion }) => `${criterion ?? ''}: ${kind}`),
  };
}

/** El planificador devuelve el ticket completo al corregirlo, y el arquitecto necesita la decisión entera que va a volver reglas. */
const WHOLE: ReadonlySet<StepName> = new Set<StepName>(['replan']);

export function brief(step: StepName, input: Fields): Fields {
  const { decisions, spec, previous, ticket } = input;
  return {
    ...input,
    ...(Array.isArray(decisions) ? { decisions: (decisions as Decision[]).map(decided) } : {}),
    ...(spec == null ? {} : { spec: specBrief(spec as Spec) }),
    ...(step === 'spec' && previous !== null ? { previous: specBrief(previous as Spec) } : {}),
    ...(ticket === undefined || WHOLE.has(step) ? {} : { ticket: ticketBrief(ticket as Ticket) }),
  };
}

const isEmpty = (value: unknown): boolean => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** Texto con sangría en lugar de JSON: las comillas y llaves también ocupan. */
export function plain(value: unknown, indent = ''): string {
  if (Array.isArray(value)) return value.map((item) => `${indent}- ${plain(item, `${indent}  `).trimStart()}`).join('\n');
  if (typeof value !== 'object' || value === null) return `${indent}${String(value).replaceAll('\n', `\n${indent}`)}`;
  return Object.entries(value)
    .filter(([, item]) => !isEmpty(item))
    .map(([name, item]) => (typeof item === 'object' ? `${indent}${name}:\n${plain(item, `${indent}  `)}` : `${indent}${name}: ${plain(item, `${indent}  `).trimStart()}`))
    .join('\n');
}
