import type { Spec } from '../core/artifacts.ts';
import type { Output } from '../core/handoffs.ts';
import { hasNoBase, NO_BASE, standing, standingText } from '../core/foundation.ts';
import { allProblems } from '../core/plan-check.ts';
import { builderPaths } from '../core/policy.ts';
import { withWorkspace } from './gates.ts';
import { createSpec, ticketProblem } from './planning.ts';
import type { Dependencies, Workspace } from './ports.ts';

type Bug = NonNullable<Output<'diagnose'>['bug']>;

const NOT_REVIEWED = 'No se revisó: es el arreglo de un error. El ticket dice qué pasa si alguien lo usa mal';

/** La especificación mínima que necesita el resto de la fábrica. La persona aprueba el ticket, que lo dice todo. */
const specFrom = (id: string, request: string, { cause, evidence, expected, ticket }: Bug): Spec => ({
  id, request, title: ticket.title, goal: expected, success: expected, bug: cause, today: evidence,
  requirements: [{ id: 'R1', text: expected }],
  omissions: { errors: NOT_REVIEWED, permissions: NOT_REVIEWED, emptyData: NOT_REVIEWED, personalData: NOT_REVIEWED, mobile: NOT_REVIEWED, repeated: NOT_REVIEWED, wayBack: NOT_REVIEWED },
  assumptions: [], outOfScope: ticket.outOfScope, questions: [], files: ticket.files, risk: ticket.risk, round: 1, integrated: [],
});

async function bugProblem({ evidence, ticket }: Bug, spec: Spec, cwd: string, workspace: Workspace, deps: Dependencies): Promise<string | null> {
  const invented: string[] = [];
  for (const { file } of evidence) if (!(await workspace.exists(cwd, file))) invented.push(file);
  return allProblems([invented.length === 0 ? null : `\`evidence\` cita ${invented.join(', ')}, que no existe en el proyecto`, ticketProblem({ ...ticket, requirements: ['R1'] }, spec, deps)]);
}

/**
 * Camino corto: una sola lectura del código y una sola aprobación antes de arreglar.
 * Lo que sigue no cambia: la prueba debe fallar primero, y el arreglo pasa por los mismos controles.
 */
export async function fix(request: string, deps: Dependencies): Promise<Spec> {
  if (hasNoBase(deps.config)) throw new Error(NO_BASE);
  const state = await deps.store.state(deps.config);
  const profiles = Object.keys(deps.config.profiles).map((name) => `${name}: ${builderPaths(deps.config, name).join(', ')}`);
  deps.log('Planificador: busca la causa del error');
  const { bug, reason } = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    const input = { request, charter: await deps.store.charter('diagnose'), standing: standing(state, null).map(standingText), profiles };
    return deps.agents.ask('diagnose', input, cwd, async ({ bug: found }) => (found === null ? null : bugProblem(found, specFrom('S000', request, found), cwd, workspace, deps)));
  });
  if (bug === null) {
    deps.log(`No es un arreglo corto: ${reason} Sigue como un pedido normal.`);
    return createSpec(request, null, deps);
  }
  const spec = specFrom(await deps.store.nextId('S'), request, bug);
  await deps.store.saveSpec(spec);
  const { ticket } = bug;
  await deps.store.saveTicket({ ...ticket, problem: `${ticket.problem}\n\nCausa: ${bug.cause}`, id: await deps.store.nextId('T'), spec: spec.id, requirements: ['R1'], decisions: [], after: [], newScreen: null });
  return spec;
}
