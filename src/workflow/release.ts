import { ask, correctionText } from '../core/corrections.ts';
import type { Run, Ticket } from '../core/artifacts.ts';
import { unpublished } from '../core/outside.ts';
import type { State } from '../core/state.ts';
import { pullText } from '../core/present.ts';
import { actionsOf, lastLive, missingGates, PIPELINE, PIPELINE_PATHS, projectCommands, type Release, workflowProblem } from '../core/release.ts';
import type { Input } from '../core/handoffs.ts';
import type { Answer } from './decide.ts';
import { outsideProblem, withWorkspace } from './gates.ts';
import { integrate } from './integrate.ts';
import type { Dependencies, Workspace } from './ports.ts';

/** Abre el pull request con lo que ya se comprobó. Si GitHub no responde, el trabajo no se pierde. */
export async function openPull(ticket: Ticket, run: Run, deps: Dependencies): Promise<void> {
  if (deps.remote === null || run.commit === null) return;
  try {
    const pull = await deps.remote.openPull(ticket.id, run.commit, `${ticket.id}: ${ticket.title}`, pullText(ticket, run));
    await deps.store.saveRun({ ...run, pull });
    deps.log(`Pull request: ${pull}`);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    await deps.store.saveRun({ ...run, notices: [...run.notices, `No se abrió el pull request: ${error.message}`] });
    deps.log(`  ${error.message}`);
  }
}

/** Los controles de GitHub corren en un equipo limpio: a veces ven lo que este computador no. Devuelve su fallo, o null. */
export async function ciProblem({ pipeline }: State, commit: string, { remote, config }: Dependencies): Promise<string | null> {
  // Mientras GitHub no tenga los controles, no hay nada que esperar.
  if (remote === null || config.release === null || pipeline.missing.length > 0) return null;
  const { state, detail } = await remote.checks(commit);
  if (state === 'pending' || state === 'none') throw new Error(`GitHub todavía está comprobando este cambio${detail === '' ? '' : ` (${detail})`}. Vuelve a decidir en unos minutos.`);
  return state === 'fail' ? `Aquí pasa, pero en GitHub falló:\n${detail}` : null;
}

export async function writePipeline(state: State, deps: Dependencies): Promise<void> {
  const { config, store, remote, repository } = deps;
  const { release } = config;
  if (release === null || remote === null) throw new Error('El proyecto no tiene `release` en su configuración.');
  deps.log('Encargado de publicación: prepara los controles de GitHub y la publicación');
  const commands = projectCommands(config);
  const decisions = state.decisions.filter(({ decision }) => decision.question.kind === 'architecture' && decision.choice !== null).map(({ decision }) => decision);
  await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await repository.head());
    const before = state.pipeline.draft;
    if (before !== null) await workspace.resume(cwd, before.commit);
    const input: Input<'pipeline'> = { charter: await store.charter('pipeline'), stack: await store.stack(), decisions, commands, release, correction: correctionText(before?.correction ?? null, before?.asked), folders: [...PIPELINE_PATHS] };
    let actions: string[] = [];
    const draft = await deps.agents.ask('pipeline', input, cwd, async () => {
      const outside = await outsideProblem(workspace, cwd, PIPELINE_PATHS);
      if (outside !== null) return outside;
      const files = (await workspace.changed(cwd)).filter((file) => /\.ya?ml$/.test(file));
      const checked = await checkWorkflows(files, commands, cwd, workspace, deps);
      if (typeof checked === 'string') return checked;
      actions = checked;
      return null;
    });
    await workspace.changed(cwd);
    const commit = await workspace.commit(cwd, 'ci: controles en GitHub y publicación');
    await repository.publish(PIPELINE, commit);
    await store.savePipeline({ ...draft, commit, thirdParty: actions.filter((action) => !/^(actions|github)\//.test(action)), correction: null, asked: before?.asked });
  });
}

/** Fija cada acción a su commit y revisa las reglas. Devuelve el problema, o las acciones que quedaron. */
async function checkWorkflows(files: readonly string[], commands: readonly string[], cwd: string, workspace: Workspace, deps: Dependencies): Promise<string | string[]> {
  if (files.length === 0) return 'No escribiste ningún archivo en .github/workflows';
  const workflows: unknown[] = [];
  for (const file of files) {
    const source = await pinned(await workspace.read(cwd, file), deps);
    if ('problem' in source) return `${file}: ${source.problem}`;
    await workspace.place(cwd, file, source.text);
    const workflow = deps.parseWorkflow(source.text);
    const problem = workflowProblem(workflow, source.text);
    if (problem !== null) return `${file} ${problem}`;
    workflows.push(workflow);
  }
  const missing = missingGates(workflows, commands);
  return missing.length > 0 ? `Los pull requests no corren estos comandos, tal cual: ${missing.join(' | ')}` : [...new Set(workflows.flatMap(actionsOf))];
}

/** El agente no tiene internet para buscar el commit de cada acción: lo pone el programa. */
async function pinned(source: string, { remote, parseWorkflow }: Dependencies): Promise<{ text: string } | { problem: string }> {
  try {
    const exact = (await remote?.pin(actionsOf(parseWorkflow(source)))) ?? new Map<string, string>();
    let text = source;
    for (const [action, commit] of exact) if (action !== commit) text = text.replaceAll(action, `${commit} # ${action.split('@')[1] ?? ''}`);
    return { text };
  } catch (error) {
    if (error instanceof Error) return { problem: error.message };
    throw error;
  }
}

export async function reviewPipeline({ pipeline: { draft } }: State, _: string, answer: Answer, deps: Dependencies): Promise<void> {
  if (draft === null) throw new Error('No hay una propuesta para revisar.');
  if (!answer.accept) return deps.store.savePipeline({ ...draft, ...ask(answer.correction, draft.asked) });
  const correction = await integrate(draft.commit, deps);
  if (correction !== null) await deps.store.savePipeline({ ...draft, correction });
}

/** Publica exactamente el commit integrado, y solo si GitHub lo aprobó. */
export async function publish(state: State, id: string, answer: Answer, deps: Dependencies): Promise<void> {
  const { publisher, repository, store, log } = deps;
  const commit = await repository.head();
  const save = (status: Release['status'], detail: string): Promise<void> => store.saveRelease({ id, commit, tickets: unpublished(state), at: new Date().toISOString(), status, detail });
  if (!answer.accept) return save('skipped', answer.correction);
  if (publisher === null) throw new Error('El proyecto no dice cómo publicar.');
  await requireReady(state, commit, deps);
  log('Publica y espera a que la aplicación responda con esta versión');
  const problem = await publisher.publish(commit);
  if (problem !== null) {
    log(`${id} no quedó bien: ${problem}`);
    return save('failed', problem);
  }
  log(`${id} quedó publicada`);
  return save('live', deps.config.release?.production?.version == null ? 'Abre. Nadie comprobó qué versión quedó' : 'Abre y muestra la versión aprobada');
}

async function requireReady(state: State, commit: string, deps: Dependencies): Promise<void> {
  await deps.remote?.requireCurrent(commit);
  await deps.remote?.push(commit);
  const failed = await ciProblem(state, commit, deps);
  if (failed !== null) throw new Error(failed);
}

/** La persona ve después que lo publicado está mal, aunque el programa lo dio por bueno. */
export async function reject(reason: string, { store, config, log }: Dependencies): Promise<void> {
  const { releases } = await store.state(config);
  const live = lastLive(releases);
  if (live === undefined) throw new Error('La fábrica no ha publicado ninguna versión que siga activa.');
  await store.saveRelease({ ...live, status: 'failed', detail: `La persona la rechazó: ${reason}` });
  log(`${live.id} quedó marcada. Para volver a la anterior: factory decidir`);
}

export async function rollback(state: State, id: string, answer: Answer, { publisher, store, log }: Dependencies): Promise<void> {
  const release = state.releases.find((item) => item.id === id);
  const previous = lastLive(state.releases);
  if (release === undefined) throw new Error(`No existe ${id}`);
  if (!answer.accept) return store.saveRelease({ ...release, status: 'live', detail: `La persona la dejó así: ${answer.correction}` });
  if (previous === undefined || publisher === null) throw new Error('No hay una versión anterior que la fábrica haya publicado.');
  const problem = await publisher.rollback(previous.commit);
  if (problem !== null) throw new Error(problem);
  await store.saveRelease({ ...release, status: 'reverted', detail: `${release.detail}. Se volvió a ${previous.id}. Los datos que cambió esta versión siguen como quedaron` });
  log(`Quedó otra vez ${previous.id}`);
}
