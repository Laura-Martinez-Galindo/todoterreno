import type { Decision } from './artifacts.ts';

const list = (items: readonly string[]): string => items.map((item) => `- ${item}`).join('\n') || '- (nada)';

type Option = NonNullable<Decision['proposal']>['options'][number];
const designLines = (option: Option): string[] =>
  'newPieces' in option ? [`   Piezas nuevas que mantener: ${option.newPieces.join(', ') || 'ninguna'}`, `   Qué falla primero: ${option.failure}`, `   Cuándo cambiaría de idea: ${option.revisit}`]
    : [];

const NOT_FOUND = { missing: 'LA PÁGINA NO DICE ESTO', closed: 'el programa no pudo leer la página: ábrela tú', broken: 'LA PÁGINA NO ABRE' } as const;
const STANCE = { for: 'A favor', against: 'En contra' } as const;
const backingLines = (option: Extract<Option, { backing: unknown }>, evidence: Decision['evidence']): string[] => {
  const lines = option.backing.flatMap(({ fact, stance }) => evidence.slice(fact - 1, fact).map(({ claim, quote, date, url }) => `   ${STANCE[stance]}: ${claim}\n     «${quote}» (${date}) ${url}`));
  return lines.length > 0 ? lines : ['   Sin fuente de afuera: sale de tu proyecto y de lo que el modelo ya sabe.'];
};

const proofLines = (option: Option, { unproven, evidence }: Decision): string[] =>
  'facts' in option
    ? option.facts.map(({ claim, url, quote, stance, date }) => {
        const wrong = unproven.find((item) => item.url === url && item.quote === quote);
        return `   ${STANCE[stance]}: ${claim}\n     «${quote}» (${date}) ${url}${wrong === undefined ? '' : ` [${NOT_FOUND[wrong.proof]}]`}`;
      })
    : [...option.sources.map((source) => `   En tu proyecto: ${source}`), ...backingLines(option, evidence)];

/** Lo que la persona lee para escoger: cada opción, lo que la respalda y lo que nadie pudo confirmar. */
export function optionsText(decision: Decision): string {
  const { question, proposal } = decision;
  if (proposal === null) {
    return [question.question, question.context, `Qué cambia según tu respuesta: ${question.why}`, ...(question.suggestion === null ? [] : [`1. ${question.suggestion} (recomendada)`])]
      .filter((part) => part !== '')
      .join('\n\n');
  }
  const options = proposal.options.map((option, index) =>
    [
      `${index + 1}. ${option.name}: ${option.summary}`,
      `   Valor: ${option.value}`,
      `   Costo: ${option.cost}`,
      `   Riesgo: ${option.risk}`,
      `   Dificultad: ${option.difficulty}`,
      `   Cambiarla después: ${option.reversibility}`,
      ...designLines(option),
      ...proofLines(option, decision),
    ].join('\n'),
  );
  return [question.question, ...options, `Recomendación: ${proposal.recommendation}`, `Sin confirmar:\n${list(proposal.unconfirmed)}`].join('\n\n');
}
