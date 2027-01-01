/** Pide tres pantallas con estilo propio para la lavandería inventada. Va en la raíz del motor. Uso: node probar-estilo.ts <config> <carpeta de salida> */
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileLab } from './src/adapters/lab.ts';
import { previewer } from './src/adapters/previews.ts';
import { configSchema } from './src/core/config.ts';
import { proposeScreens } from './src/workflow/screens.ts';
const config = { ...configSchema.parse(JSON.parse(await readFile(process.argv[2] ?? 'factory.config.json', 'utf8'))), style: 'DESIGN.md' };
const out = process.argv[3] ?? 'salida';
const log = (message: string) => console.log(message);
const lab = fileLab(import.meta.dirname, config, log);
const item = (await lab.cases('build')).find(({ name }) => name === 'construir-lavanderia');
if (item?.build == null) throw new Error('Falta el caso');
const festival = process.argv[4] === 'festival';
const ticket = festival
  ? { ...item.build.ticket, title: 'Página para vender las boletas del festival', problem: 'La gente se entera por chats y no sabe quién toca, cuándo ni cómo comprar.', interfaces: [], misuse: [], criteria: [{ id: 'C1', given: 'Alguien abre la página por primera vez', when: 'La mira cinco segundos', then: 'Sabe qué es, dónde, qué fechas y cómo comprar su boleta' }, { id: 'C2', given: 'Quiere saber quién toca', when: 'Escoge un día', then: 'Ve los grupos de ese día con su hora y su tarima' }, { id: 'C3', given: 'Quiere ir', when: 'Escoge boleta de un día ($ 60.000) o de los tres ($ 140.000)', then: 'Ve el total antes de pagar' }], newScreen: 'La página principal del festival, para quien todavía no lo conoce' }
  : { ...item.build.ticket, newScreen: 'Cómo se cobra y entrega un pedido, y cómo se ven las entregas de hoy' };
const agents = lab.agents();
await mkdir(out, { recursive: true });
await lab.inProject(item.name, async (cwd) => {
  const workspace = { open: async () => cwd, empty: async () => cwd, close: async () => undefined, changed: async () => [], exists: async (at: string, file: string) => readFile(join(at, file)).then(() => true, () => false), place: (at: string, file: string, text: string) => writeFile(join(at, file), text) };
  const charter = festival ? 'Festival Marea: tres días de música de marimba y sonidos nuevos del Pacífico en un muelle de Buenaventura, del 13 al 15 de agosto. 18 grupos, dos tarimas, cocina tradicional. Público de 20 a 45 años que llega desde Cali y Bogotá, casi siempre desde el celular. Nombre y datos inventados.' : 'Lavandería de barrio en Medellín. La usan dos personas de mostrador, de pie, con clientes esperando, en un computador viejo y a veces en el celular. Cobran en efectivo y por transferencia.';
  const real = previewer(config.app?.browser ?? 'chrome', join(out, 'final'));
  let round = 0;
  const deps = { config, agents, log, checkFacts: lab.checkFacts, repository: { head: async () => 'HEAD' }, workspace: async () => workspace,
    preview: async (id: string, folder: string, files: string[]) => {
      const result = await real(id, folder, files);
      round += 1;
      if ('pictures' in result) { await cp(join(folder, 'capturas'), join(out, `vuelta-${round}`), { recursive: true }); await writeFile(join(out, `vuelta-${round}`, 'medidas.json'), JSON.stringify(result.pages.map(({ file, look }) => ({ file, look })), null, 1)); }
      else log(`vuelta ${round}: ${result.problem}`);
      return result;
    },
    store: { style: async () => null, charter: async () => charter, saveScreens: async (screens: unknown) => writeFile(join(out, 'propuesta.json'), JSON.stringify(screens, null, 1)) } };
  const state = { specs: [], decisions: [], screens: [], tickets: [{ ticket, approved: true, run: null, merged: false }], style: { missing: true, draft: null, restyle: null } };
  await proposeScreens(state as never, ticket.id, deps as never);
});
console.log(`${agents.spentUsd().toFixed(2)} USD. Mira ${join(out, 'final', ticket.id)}`);
