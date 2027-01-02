import { correctionText } from '../core/corrections.ts';
import type { Decision } from '../core/artifacts.ts';
import type { Rule } from '../core/design.ts';
import { PROJECT } from '../core/qualities.ts';
import type { State } from '../core/state.ts';
import { InvalidDelivery, type Output } from '../core/handoffs.ts';
import { failureText } from '../core/prompt.ts';
import { outsideProblem, runGates, withWorkspace } from './gates.ts';
import { find, specOf } from './planning.ts';
import type { Dependencies, Workspace } from './ports.ts';

type Contracts = NonNullable<Decision['contracts']>;

/** Traduce una decisión de arquitectura a código que todos comparten. La persona revisa esa rama antes que nadie la use. */
export async function writeContracts(state: State, decisionId: string, deps: Dependencies): Promise<void> {
  const { decision } = find(state.decisions, (entry) => entry.decision.id === decisionId, decisionId);
  deps.log(`Arquitecto: convierte ${decisionId} en contratos y reglas`);
  const contracts = await withWorkspace(deps, (workspace) => write(decision, state, workspace, deps));
  if (contracts.commit !== null) await deps.repository.publish(decisionId, contracts.commit);
  await deps.store.saveDecision({ ...decision, contracts });
}

async function write(decision: Decision, state: State, workspace: Workspace, deps: Dependencies): Promise<Contracts> {
  const cwd = await workspace.open(await deps.repository.head());
  const folders = deps.config.contracts;
  const { correction, asked, corrects, ...given } = decision;
  if (corrects !== undefined) await workspace.resume(cwd, corrects);
  const spec = decision.spec === PROJECT ? null : specOf(state, decision.spec);
  let failure = correctionText(correction, asked);
  let commit: string | null = null;
  const check = async ({ rules }: Output<'contracts'>): Promise<string | null> => {
    const outside = await outsideProblem(workspace, cwd, folders);
    if (outside !== null) return outside;
    if ((await workspace.changed(cwd)).length > 0) commit = await workspace.commit(cwd, `feat(${decision.id}): contratos y reglas`);
    if (commit === null) return rules.length === 0 ? null : 'Describes reglas, pero no escribiste ningún archivo';
    const found = await runGates(cwd, deps, { acceptance: false });
    return found === null ? rulesProblem(rules, cwd, workspace, deps) : failureText({ ...found, commit: '' });
  };
  for (let attempt = 1; attempt <= deps.config.limits.attempts; attempt++) {
    try {
      const { summary, rules, unchecked } = await deps.agents.ask('contracts', { decision: { ...given, correction: null }, spec, failure, folders }, cwd, check);
      return { summary, commit, rules: rules.map(({ says }) => says), unchecked };
    } catch (error) {
      if (!(error instanceof InvalidDelivery)) throw error;
      failure = error.message;
    }
  }
  throw new Error(`Los contratos de ${decision.id} no pasan los controles. ${failure ?? ''}`);
}

/** Rompe y cumple cada regla a propósito. Una regla que nunca se dispara da una seguridad falsa. */
async function rulesProblem(rules: readonly Rule[], cwd: string, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  for (const { says, file, breaks, respects } of rules) {
    if (await workspace.exists(cwd, file)) return `${file} ya existe. Usa un archivo nuevo para los ejemplos de «${says}»`;
    deps.log(`  comprueba la regla: ${says}`);
    if ((await gatesWith(breaks, file, cwd, workspace, deps)) === null) return `La regla «${says}» no detecta su propio ejemplo que la rompe`;
    const annoying = await gatesWith(respects, file, cwd, workspace, deps);
    if (annoying !== null) return `La regla «${says}» también rechaza el ejemplo que la cumple. ${annoying}`;
  }
  return null;
}

async function gatesWith(content: string, file: string, cwd: string, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  await workspace.place(cwd, file, content);
  const found = await runGates(cwd, deps, { acceptance: false, prepared: true });
  await workspace.changed(cwd);
  await workspace.discard(cwd, [file]);
  return found === null ? null : failureText({ ...found, commit: '' });
}
