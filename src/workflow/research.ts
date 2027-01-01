import type { Decision } from '../core/artifacts.ts';
import type { Input } from '../core/handoffs.ts';
import { rankOf } from '../core/qualities.ts';
import { type Evidence, evidenceProblem, quotesProblem, researchProblem } from '../core/sources.ts';
import type { Dependencies } from './ports.ts';

type Tools = Pick<Dependencies, 'agents' | 'log' | 'checkFacts'>;

/** El investigador busca sin ver el código, y el programa abre cada página para confirmar que dice lo citado. */
export async function research(input: Input<'research'>, cwd: string, { agents, log, checkFacts }: Tools): Promise<Pick<Decision, 'proposal' | 'unproven'>> {
  log('Investigador: busca y compara opciones');
  let returned = false;
  let unproven: Decision['unproven'] = [];
  const proposal = await agents.ask('research', input, cwd, async ({ options }) => {
    const incomplete = researchProblem(options);
    if (incomplete !== null) return incomplete;
    const facts = options.flatMap((option) => option.facts);
    const proofs = await checkFacts(facts);
    unproven = facts.flatMap(({ url, quote }, index) => {
      const proof = proofs[index] ?? 'broken';
      return proof === 'found' ? [] : [{ url, quote, proof }];
    });
    const wrong = quotesProblem(facts, proofs);
    if (wrong === null || returned) return null;
    // Se devuelve una vez. Si aun así falta una frase, la persona ve cuál en lugar de perder la investigación.
    returned = true;
    return wrong;
  });
  return { proposal, unproven };
}

const NO_STUDY = 'Falta al menos un estudio científico: un artículo de revista, congreso o arXiv, abierto en su propia página y con una frase que esté ahí. Si de verdad no hay ninguno, devuelve lo mismo y dilo en `unconfirmed`';

/** Busca lo que otros ya aprendieron antes de que el arquitecto compare. Solo sigue lo que el programa encontró en su página. */
export async function gather(input: Input<'evidence'>, cwd: string, { agents, log, checkFacts }: Tools): Promise<Evidence[]> {
  log('Investigador: busca fuentes para el arquitecto');
  let returned = false;
  let proven: Evidence[] = [];
  await agents.ask('evidence', input, cwd, async ({ facts }) => {
    const narrow = evidenceProblem(facts);
    if (narrow !== null && !returned) {
      returned = true;
      return narrow;
    }
    const proofs = await checkFacts(facts);
    proven = facts.filter((_, index) => proofs[index] === 'found');
    const studied = input.qualities.length === 0 || proven.some(({ url }) => rankOf(url) === 'estudio');
    const wrong = [quotesProblem(facts, proofs), studied ? null : NO_STUDY].filter((problem) => problem !== null).join('. ');
    if (wrong === '' || returned) return null;
    returned = true;
    return wrong;
  });
  if (proven.length === 0) log('No encontré ninguna fuente que se pudiera comprobar. El arquitecto compara con tu proyecto y lo que ya sabe.');
  return proven;
}
