import type { Decision } from './artifacts.ts';
import { type Quality, qualityText, rankOf } from './qualities.ts';

const list = (items: readonly string[]): string => items.map((item) => `- ${item}`).join('\n') || '- (nada)';

type Option = NonNullable<Decision['proposal']>['options'][number];
const designLines = (option: Option): string[] =>
  'newPieces' in option ? [`   Piezas nuevas que mantener: ${option.newPieces.join(', ') || 'ninguna'}`, `   Qué falla primero: ${option.failure}`, `   Cuándo cambiaría de idea: ${option.revisit}`]
    : [];

const NOT_FOUND = { missing: 'LA PÁGINA NO DICE ESTO', closed: 'el programa no pudo leer la página: ábrela tú', broken: 'LA PÁGINA NO ABRE' } as const;
const rankText = (url: string): string => ({ estudio: ' [estudio científico]', norma: ' [norma oficial]', otra: '' })[rankOf(url) ?? 'otra'];
const STANCE = { for: 'A favor', against: 'En contra' } as const;
const backingLines = (option: Extract<Option, { backing: unknown }>, evidence: Decision['evidence']): string[] => {
  const lines = option.backing.flatMap(({ fact, stance }) => evidence.slice(fact - 1, fact).map(({ claim, quote, date, url }) => `   ${STANCE[stance]}: ${claim}\n     «${quote}» (${date}) ${url}${rankText(url)}`));
  return lines.length > 0 ? lines : ['   Sin fuente de afuera: sale de tu proyecto y de lo que el modelo ya sabe.'];
};

const proofLines = (option: Option, { unproven, evidence }: Decision): string[] =>
  'facts' in option
    ? option.facts.map(({ claim, url, quote, stance, date }) => {
        const wrong = unproven.find((item) => item.url === url && item.quote === quote);
        return `   ${STANCE[stance]}: ${claim}\n     «${quote}» (${date}) ${url}${wrong === undefined ? '' : ` [${NOT_FOUND[wrong.proof]}]`}`;
      })
    : [...option.sources.map((source) => `   En tu proyecto: ${source}`), ...backingLines(option, evidence)];

const MARK = { cumple: '✅', 'en parte': '⚠️', 'no cumple': '❌' } as const;
const cell = (words: string): string => words.replaceAll('|', '/').replaceAll('\n', ' ');

/** Cada atributo que aprobó la persona frente a cada opción, para comparar de un vistazo. */
function comparison(options: readonly Option[], qualities: readonly Quality[], evidence: Decision['evidence']): string {
  const row = (quality: Quality): string => {
    const cells = options.map((option) => {
      const fit = 'fits' in option ? option.fits?.find((item) => item.quality === quality.id) : undefined;
      const source = fit?.fact == null ? '' : ` ([fuente](${evidence[fit.fact - 1]?.url ?? ''}))`;
      return fit === undefined ? '' : `${MARK[fit.level]} ${fit.level}: ${cell(fit.why)}${source}`;
    });
    return `| ${cell(qualityText(quality))}${quality.weight === 'manda' ? ' **(manda)**' : ''} | ${cells.join(' | ')} |`;
  };
  return [`| Lo que debe cumplir | ${options.map(({ name }, index) => `${index + 1}. ${cell(name)}`).join(' | ')} |`, `|${' --- |'.repeat(options.length + 1)}`, ...qualities.map(row)].join('\n');
}

/** Con cuántas fuentes serias se comparó, dicho aunque sean cero. */
function sourcesText(evidence: Decision['evidence']): string {
  const ranks = evidence.map(({ url }) => rankOf(url));
  const count = (rank: string): number => ranks.filter((item) => item === rank).length;
  return `Fuentes que el programa abrió y comprobó: ${evidence.length}. Estudios científicos: ${count('estudio') || 'ninguno'}. Normas oficiales: ${count('norma') || 'ninguna'}.`;
}

const partsLines = (option: Option): string[] =>
  'parts' in option && option.parts !== undefined
    ? ['   Partes:', ...option.parts.map(({ name, does, talksTo }) => `   - ${name}: ${does}${talksTo.length === 0 ? '' : ` Habla con: ${talksTo.join(', ')}`}`)]
    : [];
const changesLines = (option: Option): string[] =>
  'changes' in option && option.changes !== undefined && option.changes.length > 0 ? [`   Tickets ya planeados que habría que corregir: ${option.changes.map(({ ticket, why }) => `${ticket} (${why})`).join('; ')}`] : [];

/** Lo que la persona lee para escoger: cada opción, lo que la respalda y lo que nadie pudo confirmar. */
export function optionsText(decision: Decision): string {
  const { question, proposal, qualities, evidence } = decision;
  if (proposal === null) {
    return [question.question, question.context, `Qué cambia según tu respuesta: ${question.why}`, ...(question.suggestion === null ? [] : [`1. ${question.suggestion} (recomendada)`])]
      .filter((part) => part !== '')
      .join('\n\n');
  }
  const options = proposal.options.map((option, index) =>
    [
      `${index + 1}. ${option.name}: ${option.summary}`,
      ...partsLines(option),
      `   Valor: ${option.value}`,
      `   Costo: ${option.cost}`,
      `   Riesgo: ${option.risk}`,
      `   Dificultad: ${option.difficulty}`,
      `   Cambiarla después: ${option.reversibility}`,
      ...designLines(option),
      ...changesLines(option),
      ...proofLines(option, decision),
    ].join('\n'),
  );
  const whole = qualities === undefined ? [] : [comparison(proposal.options, qualities, evidence), sourcesText(evidence)];
  return [question.question, ...whole, ...options, `Recomendación: ${proposal.recommendation}`, `Sin confirmar:\n${list(proposal.unconfirmed)}`].join('\n\n');
}
