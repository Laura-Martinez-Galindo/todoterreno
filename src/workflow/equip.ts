import { type Document, type Equip, provenOnly } from '../core/equip.ts';
import { quotesProblem } from '../core/sources.ts';
import { withWorkspace } from './gates.ts';
import type { Dependencies } from './ports.ts';

/** El investigador busca lo que un proyecto de ese negocio exige, y el programa descarta lo que no encuentre en su página. */
export async function findKnowledge(deps: Dependencies): Promise<Equip> {
  const { agents, checkFacts, store, log, config } = deps;
  const charter = await store.charter('equip');
  if (charter === null) throw new Error('Primero cuenta en la ficha del proyecto qué negocio es. Sin eso solo encontraría consejos para cualquiera.');
  log('Investigador: busca lo que hay que saber de este negocio');
  let documents: Document[] = [];
  const input = { charter, stack: await store.stack(), known: config.resources.map(({ where, about }) => `${where}: ${about}`) };
  const found = await withWorkspace(deps, async (workspace) =>
    agents.ask('equip', input, await workspace.empty(), async (output) => {
      const facts = output.documents.flatMap((document) => document.facts);
      const proofs = await checkFacts(facts);
      documents = provenOnly(output.documents, new Map(facts.map((fact, index) => [fact, proofs[index] ?? 'broken'])));
      // Con un documento comprobado basta para seguir: lo que falte no se escribe, y la persona no pierde lo demás.
      return documents.length > 0 || facts.length === 0 ? null : quotesProblem(facts, proofs);
    }),
  );
  const written = (list: readonly Document[]): number => list.reduce((total, { facts }) => total + facts.length, 0);
  const lost = written(found.documents) - written(documents);
  if (lost > 0) log(`Quité ${lost} dato(s) que no pude encontrar en la página que citaban.`);
  return { ...found, documents };
}
