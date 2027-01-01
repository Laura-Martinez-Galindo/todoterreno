import { type Document, type Equip, provenOnly } from '../core/equip.ts';
import { standing, standingText } from '../core/foundation.ts';
import { quotesProblem } from '../core/sources.ts';
import { withWorkspace } from './gates.ts';
import type { Dependencies } from './ports.ts';

/** El investigador busca lo que exigen ese negocio y las tecnologías que usa, y el programa descarta lo que no encuentre en su página. */
export async function findKnowledge(deps: Dependencies): Promise<Equip> {
  const { agents, checkFacts, store, log, config } = deps;
  const charter = await store.charter('equip');
  if (charter === null) throw new Error('Primero cuenta en la ficha del proyecto qué negocio es. Sin eso solo encontraría consejos para cualquiera.');
  log('Investigador: busca lo que hay que saber de este negocio y de sus tecnologías');
  let documents: Document[] = [];
  let returned = false;
  const input = {
    charter, stack: await store.stack(), sites: await store.sites(), decided: standing(await store.state(config), null).map(standingText),
    known: config.resources.map(({ where, about }) => `${where}: ${about}`),
  };
  const found = await withWorkspace(deps, async (workspace) =>
    agents.ask('equip', input, await workspace.empty(), async (output) => {
      const facts = output.documents.flatMap((document) => document.facts);
      const proofs = await checkFacts(facts);
      documents = provenOnly(output.documents, new Map(facts.map((fact, index) => [fact, proofs[index] ?? 'broken'])));
      const wrong = quotesProblem(facts, proofs);
      if (wrong === null || (returned && documents.length > 0)) return null;
      // Se devuelve una vez para que corrija la cita o busque otra página. Lo que siga sin comprobarse no se escribe.
      returned = true;
      return wrong;
    }),
  );
  const written = (list: readonly Document[]): number => list.reduce((total, { facts }) => total + facts.length, 0);
  const lost = written(found.documents) - written(documents);
  if (lost > 0) log(`Quité ${lost} dato(s) que no pude encontrar en la página que citaban.`);
  return { ...found, documents };
}
