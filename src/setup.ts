import { createInterface } from 'node:readline/promises';
import { requireDoctor } from './adapters/doctor.ts';
import { git } from './adapters/git.ts';
import { inspectProject, saveKnowledge, saveProject } from './adapters/prepare.ts';
import type { Told } from './core/prepare.ts';
import { resourcesOf } from './core/equip.ts';
import { askKnowledge, askProject, requirePerson } from './terminal.ts';
import { findKnowledge } from './workflow/equip.ts';
import type { Dependencies } from './workflow/ports.ts';

/** La segunda vez, cuando el proyecto ya tiene base, la ficha y lo demás ya están. */
const NOTHING: Told = { business: '', size: '', delicate: '', rules: '', pulls: false, url: '' };

export async function prepare(log: (message: string) => void): Promise<void> {
  requirePerson();
  const repo = (await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim();
  const found = await inspectProject(repo);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const gaps = await saveProject(repo, found, found.previous === null ? await askProject(terminal, found) : NOTHING);
    log(`\nCreé factory.config.json y ficha.md. Léelos.${gaps.length > 0 ? `\n\nPara completar:\n${gaps.map((gap) => `- ${gap}`).join('\n')}` : ''}\n\nCuando estén bien, guárdalos en Git y sigue con: factory revisar\nDespués, para que los agentes aprendan de tu negocio: factory equipar`);
  } finally {
    terminal.close();
  }
}

/** Le da a la fábrica lo que le falta saber de este negocio. */
export async function equip(deps: Dependencies & { readonly repo: string }): Promise<void> {
  requirePerson();
  await requireDoctor(deps.repo, deps.config);
  const found = await findKnowledge(deps);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const kept = await askKnowledge(terminal, found);
    await saveKnowledge(deps.repo, kept.documents, resourcesOf(kept.documents, kept.pages, deps.config.resources));
  } finally {
    terminal.close();
  }
  if (found.tools.length > 0) deps.log(`\nServidores MCP que podrían servir. No instalé ninguno: revísalos y, si te convencen, agrégalos a \`mcp\`:\n${found.tools.map(({ name, url, why }) => `- ${name}: ${why} ${url}`).join('\n')}`);
  if (found.missing.length > 0) deps.log(`\nEsto solo lo sabes tú. Agrégalo a la ficha:\n${found.missing.map((item) => `- ${item}`).join('\n')}`);
  deps.log('\nLo que aceptaste quedó en docs/conocimiento y en factory.config.json. Guárdalo en Git para que los agentes lo usen.');
}
