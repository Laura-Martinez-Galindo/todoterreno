import type { Decision, Failure, Ticket } from '../core/artifacts.ts';
import type { Config } from '../core/config.ts';
import { matches } from '../core/policy.ts';
import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { secretsIn, weakTests } from '../core/inspect.ts';
import { missingTool, ranNothing, testNames } from '../core/tooling.ts';
import { type Mutant, mutants, mutantText } from '../core/mutants.ts';
import { trimOutput } from '../core/prompt.ts';
import { outsideProblem, setup, Stop } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';

const MUTANTS = 6;
const REPEATS = 2;

/** El autor escribe las pruebas y el programa las corre antes de que exista el cambio. Devuelve el commit con las pruebas. */
export async function writeTests(ticket: Ticket, decisions: readonly Decision[], base: string, workspace: Workspace, deps: Dependencies): Promise<string> {
  const cwd = await workspace.open(base);
  const { paths: folders, e2e } = deps.config.acceptance;
  const files = new Set<string>();
  /** Copia limpia donde se corren: solo cuenta lo que quedó guardado. */
  let checkDir: string | null = null;
  const openCheck = async (): Promise<string> => {
    const opened = await workspace.open(base);
    await setup(opened, deps);
    return opened;
  };
  let commit = base;
  const seen = new Set<string>();
  deps.log('Autor de pruebas: escribe las pruebas sin ver la implementación');
  const reject = async (output: Output<'tests'>): Promise<string | null> => {
    const outside = await outsideProblem(workspace, cwd, folders);
    if (outside !== null) return outside;
    const changed = await workspace.changed(cwd);
    for (const file of changed) files.add(file);
    if (changed.length > 0) commit = await workspace.commit(cwd, `test(${ticket.id}): criterios de aceptación`);
    const unfit = await unfitProblem(ticket, output, [...files], await workspace.diff(base, commit), cwd, workspace, deps);
    if (unfit !== null) return unfit;
    checkDir ??= await openCheck();
    const idle = await idleProblem(await withTests(ticket, [...files].filter((file) => !seen.has(file)), cwd, workspace, deps.config.acceptance), checkDir, { ticket, base }, workspace, deps);
    if (idle !== null) return idle;
    for (const file of files) seen.add(file);
    await workspace.combine(checkDir, commit);
    deps.log('Control: cada prueba nueva debe fallar antes de construir');
    return redProblem(ticket, output.already, checkDir, deps);
  };
  try {
    await deps.agents.ask('tests', { ticket, names: testNames(ticket.id, 'C1', deps.config.acceptance.separator), ...(deps.config.platform === null ? {} : { platform: deps.config.platform }), decisions: [...decisions], folders, e2e: ticket.profiles.includes('frontend') ? (e2e ?? []) : [], command: deps.config.acceptance.run }, cwd, reject);
  } catch (error) {
    // Unas pruebas que no sirven son un problema del ticket: lo recibe el planificador.
    if (error instanceof InvalidDelivery) throw new Stop(error.message);
    throw error;
  }
  return commit;
}

/** Lo que está mal sin necesidad de correr nada. */
const unfitProblem = async (ticket: Ticket, { offScreen }: Output<'tests'>, files: readonly string[], diff: string, cwd: string, workspace: Workspace, deps: Dependencies): Promise<string | null> =>
  (await missingTest(ticket, files, cwd, workspace, deps.config.acceptance)) ?? qualityProblem(diff) ?? (await screenProblem(ticket, offScreen, files, cwd, workspace, deps));

/** Los que nombran un criterio. Los demás son ayudas que las pruebas importan, o archivos que el autor ya borró. */
async function withTests({ id }: Ticket, files: readonly string[], cwd: string, workspace: Workspace, { separator }: Config['acceptance']): Promise<string[]> {
  const named = await Promise.all(files.map((file) => workspace.contains(cwd, [file], `${id}${separator}`)));
  return files.filter((_, index) => named[index]);
}

/**
 * Un archivo que el comando no corre parece una prueba que siempre pasa. Para saberlo con cualquier herramienta,
 * se deja solo y con un error a propósito: si el comando termina bien, no lo leyó.
 */
async function idleProblem(files: readonly string[], cwd: string, { ticket, base }: { readonly ticket: Pick<Ticket, 'id'>; readonly base: string }, workspace: Workspace, { commands, config, log }: Dependencies): Promise<string | null> {
  if (files.length > 0) log('Control: el proyecto debe correr cada archivo de pruebas nuevo');
  for (const file of files) {
    await workspace.combine(cwd, base);
    await workspace.place(cwd, file, `${ticket.id}-C0 roto a propósito (((\n`);
    const { ok, output } = await commands.run(config.acceptance.run, cwd);
    await workspace.discard(cwd, await workspace.changed(cwd));
    if (ok || ranNothing(output)) return `El comando de pruebas del proyecto no corre ${file}, así que esas pruebas no comprueban nada. Corre esto: ${config.acceptance.run}. Pásalas a un archivo con el nombre, la carpeta y la herramienta que ese comando sí lee`;
  }
  return null;
}

async function missingTest({ id: ticket, criteria }: Ticket, files: readonly string[], cwd: string, workspace: Workspace, { separator }: Config['acceptance']): Promise<string | null> {
  for (const { id } of criteria) if (!(await workspace.contains(cwd, files, `${ticket}${separator}${id}`))) return `Falta la prueba del criterio ${ticket}${separator}${id}`;
  return null;
}

/** En un ticket con pantalla, lo que ve la persona se prueba usando la aplicación completa. */
async function screenProblem({ id: ticket, criteria, profiles }: Ticket, offScreen: readonly string[], files: readonly string[], cwd: string, workspace: Workspace, { config }: Dependencies): Promise<string | null> {
  const { e2e, separator } = config.acceptance;
  if (e2e === null || !profiles.includes('frontend')) return null;
  const visible = criteria.filter(({ id }) => !offScreen.includes(id));
  if (visible.length === 0) return 'El ticket tiene pantalla: al menos un criterio debe probarse en la aplicación completa';
  const inApp = files.filter((file) => matches(file, e2e));
  for (const { id } of visible) if (!(await workspace.contains(cwd, inApp, `${ticket}${separator}${id}`))) return `Falta la prueba E2E de ${ticket}${separator}${id} en ${e2e.join(', ')}. Si no se ve en pantalla, ponlo en \`offScreen\``;
  return null;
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

function resultProblem(name: string, expected: boolean, { ok, output }: { readonly ok: boolean; readonly output: string }): string | null {
  if (ok) return expected ? null : `La prueba de ${name} ya pasa sin haber construido nada, así que no demuestra el cambio. Si solo protege algo que ya funciona, ponlo en \`already\``;
  if (ranNothing(output)) return `El comando no encontró ninguna prueba que se llame ${name}. Ponlo al comienzo de su nombre`;
  const missing = missingTool(output);
  if (missing !== null) return `La prueba de ${name} no falla porque falte el cambio, sino porque ${missing}. Usa las herramientas que el proyecto ya tiene`;
  return expected ? `Dijiste que ${name} ya se cumple hoy, pero su prueba falla:\n${trimOutput(output)}` : null;
}

/** Una prueba que ya pasa no demuestra el cambio, salvo que su autor diga que solo protege algo que ya funciona. */
export async function redProblem({ id: ticket, criteria }: Pick<Ticket, 'id' | 'criteria'>, already: readonly string[], cwd: string, { commands, config }: Pick<Dependencies, 'commands' | 'config'>): Promise<string | null> {
  const { run, one, separator } = config.acceptance;
  if (criteria.every(({ id }) => already.includes(id))) return 'Pusiste todos los criterios en `already`: ninguna prueba demuestra el cambio';
  if (one === null) return (await commands.run(run, cwd)).ok ? 'Las pruebas nuevas pasan sin haber construido nada, así que no demuestran el cambio' : null;
  for (const { id } of criteria) {
    const result = await commands.run(one.replaceAll('{name}', `${ticket}${separator}${id}`), cwd);
    const problem = resultProblem(`${ticket}${separator}${id}`, already.includes(id), result);
    if (problem !== null) return problem;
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
    if ((await commands.run(config.acceptance.run, cwd, { timeoutMs: patience })).ok) survivors.push(mutant);
    await workspace.combine(cwd, commit);
  }
  return survivors.map(mutantText);
}
