import type { Spec, SpecDraft, Ticket } from './artifacts.ts';

/** Después de estas rondas de preguntas, lo que falte se decide como suposición visible. */
export const MAX_ROUNDS = 3;

const VAGUE =
  /(?<!\p{L})(rápid[oa]s?|rápidamente|fácil(es|mente)?|sencillamente|intuitiv[oa]s?|robust[oa]s?|correctamente|adecuad[oa]s?|adecuadamente|apropiad[oa]s?|eficientes?|eficientemente|amigables?|óptim[oa]s?|fast|quickly|easy|easily|intuitive|robust|properly|appropriate|user-friendly)(?!\p{L})/iu;

/** Una palabra que nadie puede medir. Lo que va entre comillas es texto de la pantalla y no cuenta. */
export const vagueWord = (text: string): string | null => VAGUE.exec(text.replace(/«[^»]*»|"[^"]*"|“[^”]*”/g, ''))?.[0] ?? null;

const vagueProblem = (name: string, text: string): string | null => {
  const word = vagueWord(text);
  return word === null ? null : `${name} usa «${word}», que no se puede comprobar. Cámbialo por un número, un tiempo o una acción`;
};

const firstProblem = (problems: readonly (string | null)[]): string | null => problems.find((problem) => problem !== null) ?? null;

const repeatedId = (items: readonly { readonly id: string }[]): string | null => {
  const ids = items.map(({ id }) => id);
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  return repeated === undefined ? null : `${repeated} está repetido`;
};

const FAILURE = /^(si|if)(?!\p{L})/iu;
const handlesFailure = ({ omissions, requirements }: SpecDraft): boolean =>
  /^no aplica/i.test(omissions.errors) || requirements.some(({ text }) => FAILURE.test(text));

/** Lo que una spec debe cumplir y un programa puede comprobar sin opinar. */
export function specProblem(draft: SpecDraft, previous: Spec | null): string | null {
  const bare = draft.questions.find(({ kind, suggestion }) => kind === 'person' && suggestion === null);
  return firstProblem([
    repeatedId(draft.requirements),
    ...draft.requirements.map(({ id, text }) => vagueProblem(id, text)),
    vagueProblem('success', draft.success),
    handlesFailure(draft) ? null : 'Falta al menos un requisito «Si… entonces…» que diga qué pasa cuando algo falla',
    bare === undefined ? null : `La pregunta ${bare.id} es para la persona y necesita tu recomendación en \`suggestion\``,
    (previous?.round ?? 0) >= MAX_ROUNDS && draft.questions.length > 0
      ? `Ya hubo ${MAX_ROUNDS} rondas de preguntas. Decide lo que falta y ponlo en \`assumptions\``
      : null,
  ]);
}

export const criteriaProblem = ({ criteria }: Pick<Ticket, 'criteria'>): string | null =>
  firstProblem([repeatedId(criteria), ...criteria.map(({ id, then }) => vagueProblem(id, then))]);
