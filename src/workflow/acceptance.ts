import type { Decision, Failure, Ticket } from '../core/artifacts.ts';
import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { secretsIn, weakTests } from '../core/inspect.ts';
import { type Mutant, mutants, mutantText } from '../core/mutants.ts';
import { trimOutput } from '../core/prompt.ts';
import { requireAllowed, setup, Stop } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';

const MUTANTS = 6;
const REPEATS = 2;

/** El autor escribe las pruebas y el programa las corre antes de que exista el cambio. Devuelve el commit con las pruebas. */
export async function writeTests(ticket: Ticket, decisions: readonly Decision[], base: string, workspace: Workspace, deps: Dependencies): Promise<string> {
  const cwd = await workspace.open(base);
  const files = new Set<string>();
  let commit = base;
  let checkDir: string | null = null;
  deps.log('Autor de pruebas: escribe las pruebas sin ver la implementación');
  const reject = async (output: Output<'tests'>): Promise<string | null> => {
    const changed = await requireAllowed(workspace, cwd, deps.config.acceptance.paths, 'El autor de pruebas');
    for (const file of changed) files.add(file);
    if (changed.length > 0) commit = await workspace.commit(cwd, `test(${ticket.id}): criterios de aceptación`);
    for (const { id } of ticket.criteria) {
      if (!(await workspace.contains(cwd, [...files], `${ticket.id}-${id}`))) return `Falta la prueba del criterio ${ticket.id}-${id}`;
    }
    const weak = qualityProblem(await workspace.diff(base, commit));
    if (weak !== null) return weak;
    // Se corren en una copia limpia: solo cuenta lo que quedó guardado.
    if (checkDir === null) {
      checkDir = await workspace.open(commit);
      await setup(checkDir, deps);
    } else await workspace.combine(checkDir, commit);
    deps.log('Control: cada prueba nueva debe fallar antes de construir');
    return redProblem(ticket, output.already, checkDir, deps);
  };
  try {
    await deps.agents.ask('tests', { ticket, decisions: [...decisions] }, cwd, reject);
  } catch (error) {
    // Unas pruebas que no sirven son un problema del ticket: lo recibe el planificador.
    if (error instanceof InvalidDelivery) throw new Stop(error.message);
    throw error;
  }
  return commit;
}

/** Lo que un programa puede ver en el texto, sin correr nada. */
export function qualityProblem(diff: string): string | null {
  const secrets = secretsIn(diff);
  if (secrets.length > 0) return `Hay claves en el código. Quítalas y usa variables de entorno: ${secrets.join('; ')}`;
  const weak = weakTests(diff);
  return weak.length > 0 ? `Hay pruebas que no son confiables: ${weak.join('; ')}` : null;
}

/** Repite las pruebas sin cambiar nada. Si una vez falla, el resultado depende de la suerte. Devuelve también cuánto tardan. */
export async function repeat(cwd: string, { commands, config, log }: Dependencies): Promise<{ failure: Omit<Failure, 'commit'> | null; ms: number }> {
  log(`Control: repite las pruebas ${REPEATS} veces para ver si siempre dan lo mismo`);
  const start = Date.now();
  for (let count = 0; count < REPEATS; count++) {
    const result = await commands.run(config.acceptance.run, cwd);
    if (!result.ok) return { failure: { source: 'resultado inestable', detail: `Las mismas pruebas pasaron antes y ahora fallan, sin cambiar nada. Busca orden, hora, azar o datos compartidos:\n${trimOutput(result.output)}` }, ms: 0 };
  }
  return { failure: null, ms: (Date.now() - start) / REPEATS };
}

/** Una prueba que ya pasa no demuestra el cambio, salvo que su autor diga que solo protege algo que ya funciona. */
export async function redProblem({ id: ticket, criteria }: Pick<Ticket, 'id' | 'criteria'>, already: readonly string[], cwd: string, { commands, config }: Pick<Dependencies, 'commands' | 'config'>): Promise<string | null> {
  const { run, one } = config.acceptance;
  if (criteria.every(({ id }) => already.includes(id))) return 'Pusiste todos los criterios en `already`: ninguna prueba demuestra el cambio';
  if (one === null) return (await commands.run(run, cwd)).ok ? 'Las pruebas nuevas pasan sin haber construido nada, así que no demuestran el cambio' : null;
  for (const { id } of criteria) {
    const result = await commands.run(one.replaceAll('{name}', `${ticket}-${id}`), cwd);
    if (result.ok === already.includes(id)) continue;
    return result.ok
      ? `La prueba de ${ticket}-${id} ya pasa sin haber construido nada, así que no demuestra el cambio. Si solo protege algo que ya funciona, ponlo en \`already\``
      : `Dijiste que ${id} ya se cumple hoy, pero su prueba falla:\n${trimOutput(result.output)}`;
  }
  return null;
}

/** Rompe a propósito unas líneas del cambio y devuelve las que ninguna prueba notó. Deja la carpeta como estaba. */
export async function unnoticed(diff: string, ms: number, cwd: string, commit: string, workspace: Workspace, { commands, config, log }: Dependencies): Promise<string[]> {
  const tried = mutants(diff, MUTANTS);
  if (tried.length === 0) return [];
  log(`Control: rompe ${tried.length} línea(s) a propósito para ver si las pruebas lo notan`);
  const survivors: Mutant[] = [];
  // Un cambio puede dejar un ciclo sin fin. Si tarda mucho más que lo normal, las pruebas lo notaron.
  const patience = Math.max(30_000, ms * 4);
  for (const mutant of tried) {
    await workspace.replaceLine(cwd, mutant.file, mutant.line, mutant.after);
    if ((await commands.run(config.acceptance.run, cwd, patience)).ok) survivors.push(mutant);
    await workspace.combine(cwd, commit);
  }
  return survivors.map(mutantText);
}
