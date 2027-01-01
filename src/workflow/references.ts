import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { evidenceProblem, quotesProblem } from '../core/sources.ts';
import { withWorkspace } from './gates.ts';
import type { Dependencies } from './ports.ts';

type Found = Output<'references'>;
const NOTHING: Found = { facts: [], looks: [] };

/** Cómo son las pantallas reales del oficio y qué mirar. Dibujar sin esto es peor que con ello, pero mejor que detenerse. */
export async function findReferences(screen: string, deps: Dependencies): Promise<Found> {
  deps.log('Investigador: busca referencias para el diseñador');
  const input = { screen, charter: await deps.store.charter('references') };
  let returned = false;
  let proven: Found['facts'] = [];
  const ask = withWorkspace(deps, async (workspace) =>
    deps.agents.ask('references', input, await workspace.empty(), async ({ facts }) => {
      const proofs = await deps.checkFacts(facts);
      proven = facts.filter((_, index) => proofs[index] === 'found');
      const wrong = evidenceProblem(facts) ?? quotesProblem(facts, proofs);
      if (wrong === null || returned) return null;
      returned = true;
      return wrong;
    }));
  const { looks } = await ask.catch((error: unknown) => {
    if (error instanceof InvalidDelivery) return NOTHING;
    throw error;
  });
  return { facts: proven, looks };
}
