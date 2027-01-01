import { createInterface } from 'node:readline/promises';
import { z } from 'zod';
import { requireDoctor } from './adapters/doctor.ts';
import { git } from './adapters/git.ts';
import { inspectProject, saveKnowledge, saveProject } from './adapters/prepare.ts';
import { commandsSchema, type Found, type Told } from './core/prepare.ts';
import { type Equip, resourcesOf } from './core/equip.ts';
import { saveFound } from './chat.ts';
import { readJson } from './adapters/files.ts';
import { askKnowledge, askProject, requirePerson } from './terminal.ts';
import { findKnowledge } from './workflow/equip.ts';
import type { Dependencies } from './workflow/ports.ts';

/** La segunda vez, cuando el proyecto ya tiene base, la ficha y lo demás ya están. */
const NOTHING: Told = { business: '', size: '', delicate: '', rules: '', pulls: false, url: '' };

/** Los datos del negocio los puede pasar Claude, con lo que la persona le contó: no aprueban nada y ella los lee en la ficha. */
const toldSchema = z.strictObject({ business: z.string().default(''), size: z.string().default(''), delicate: z.string().default(''), rules: z.string().default(''), pulls: z.boolean().default(false), url: z.string().default(''), commands: commandsSchema.optional() });

async function readTold(file: string): Promise<Told> {
  const told = await readJson(file, toldSchema);
  if (told === null) throw new Error(`No existe ${file}.`);
  return told;
}

/** La segunda vez solo cuentan los comandos: la ficha ya existe. */
async function toldOf(found: Found, file: string | undefined): Promise<Told> {
  const told = file === undefined ? null : await readTold(file);
  if (found.previous !== null) return { ...NOTHING, commands: told?.commands };
  if (told?.business === '') throw new Error('Falta `business`: qué negocio es, en qué país y quién usa la aplicación.');
  if (told !== null) return told;
  requirePerson();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await askProject(terminal, found);
  } finally {
    terminal.close();
  }
}

export async function prepare(log: (message: string) => void, file?: string): Promise<void> {
  const repo = (await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim();
  const found = await inspectProject(repo);
  const gaps = await saveProject(repo, found, await toldOf(found, file));
  log(`\nCreé factory.config.json y ficha.md. Léelos.${gaps.length > 0 ? `\n\nPara completar:\n${gaps.map((gap) => `- ${gap}`).join('\n')}` : ''}\n\nCuando estén bien, guárdalos en Git y sigue con: factory revisar\nDespués, para que los agentes aprendan de tu negocio: factory equipar`);
}

/** Le da a la fábrica lo que le falta saber de este negocio. */
export async function equip(deps: Dependencies & { readonly repo: string }): Promise<void> {
  await requireDoctor(deps.repo, deps.config);
  const found = await findKnowledge(deps);
  if (!process.stdin.isTTY) {
    await saveFound(deps.repo, found);
    tell(found, deps.log);
    deps.log('\nLos documentos esperan a que los lea la persona: factory preguntar');
    return;
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const kept = await askKnowledge(terminal, found);
    await saveKnowledge(deps.repo, kept.documents, resourcesOf(kept.documents, kept.pages, deps.config.resources));
  } finally {
    terminal.close();
  }
  tell(found, deps.log);
  deps.log('\nLo que aceptaste quedó en docs/conocimiento y en factory.config.json. Guárdalo en Git para que los agentes lo usen.');
}

function tell(found: Equip, log: (message: string) => void): void {
  if (found.tools.length > 0) log(`\nServidores MCP que podrían servir. No instalé ninguno: revísalos y, si te convencen, agrégalos a \`mcp\`:\n${found.tools.map(({ name, url, why }) => `- ${name}: ${why} ${url}`).join('\n')}`);
  if (found.missing.length > 0) log(`\nEsto solo lo sabes tú. Agrégalo a la ficha:\n${found.missing.map((item) => `- ${item}`).join('\n')}`);
}
