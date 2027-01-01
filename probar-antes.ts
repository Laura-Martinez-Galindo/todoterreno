/** Pide tres pantallas de verdad para el caso de la lavandería y las deja juntas. Va en la raíz del motor. */
import { cp, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileLab } from './src/adapters/lab.ts';
import { previewer } from './src/adapters/previews.ts';
import { configSchema } from './src/core/config.ts';
import { PROPOSALS } from './src/core/screens.ts';

const config = configSchema.parse(JSON.parse(await readFile(process.argv[2] ?? 'factory.config.json', 'utf8')));
const lab = fileLab(import.meta.dirname, config, (message) => console.log(message));
const item = (await lab.cases('build')).find(({ name }) => name === 'construir-lavanderia');
if (item?.build == null) throw new Error('Falta el caso');
const ticket = { ...item.build.ticket, newScreen: 'Cómo se cobra y entrega un pedido, y cómo se ven las entregas de hoy' };
const target = join(import.meta.dirname, 'pantallas-de-prueba');
const agents = lab.agents();
await lab.inProject(item.name, async (cwd) => {
  const draft = await agents.ask('screens', { ticket, decisions: [], correction: null, style: null, folders: [`${PROPOSALS}/**`] }, cwd, async ({ options }) => {
    const result = await previewer(config.app?.browser ?? 'chrome', target)(ticket.id, join(cwd, PROPOSALS), options.map(({ file }) => file));
    if ('problem' in result) console.log(`devuelta: ${result.problem}`);
    return 'problem' in result ? result.problem : null;
  });
  await mkdir(target, { recursive: true });
  await cp(join(cwd, PROPOSALS), join(target, 'html'), { recursive: true });
  console.log(JSON.stringify(draft, null, 1));
});
console.log(`${agents.spentUsd().toFixed(2)} USD. Ábrelas en ${join(target, ticket.id, 'index.html')}`);
