import type { Config } from '../core/config.ts';
import {
  answersProblem, applyEdits, type EvalCase, failing, failsClearly, type Improvement, judged, type Measured, passesProgram, REPEATS, type Score, verdict,
} from '../core/evals.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { specProblem } from '../core/plan-check.ts';
import type { Agents, Lab } from './ports.ts';
import { review } from './review.ts';

const ATTEMPTS = 3;

export interface Bench {
  readonly lab: Lab;
  readonly config: Config;
  readonly log: (message: string) => void;
}
type Delivery = Readonly<Record<string, unknown>>;
const textOf = (delivery: Delivery): string => JSON.stringify(delivery, null, 1);

const plan = (request: string, cwd: string, agents: Agents): Promise<Delivery> =>
  agents.ask('spec', { request, charter: null, previous: null, decisions: [], otherSpecs: [], repeatedFailures: [] }, cwd, (output) => specProblem(output, null));

async function verify({ ticket, app }: NonNullable<EvalCase['work']>, cwd: string, { agents, lab, log }: Omit<Bench, 'config'> & { agents: Agents }): Promise<Delivery> {
  const request = { ticket, decisions: [], changes: 'Todo lo que hay en esta carpeta es nuevo.', results: [], mode: 'review' as const };
  const { report, failure } = await review(request, cwd, { agents, log, openApp: (folder) => lab.openApp(app, folder) });
  if (report === null) throw new Error(failure?.detail);
  return report;
}

/** Corre un caso una vez. null: el agente no logró una entrega válida, y cuenta como fallo de todas las comprobaciones. */
async function attempt(item: EvalCase, agents: Agents, { lab, log }: Bench): Promise<Delivery | null> {
  try {
    return await lab.inProject(item.name, (cwd) => (item.work === null ? plan(item.request, cwd, agents) : verify(item.work, cwd, { agents, lab, log })));
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    // Sin el motivo, una entrega rechazada parece un error de criterio del agente.
    log(`  ${item.name}: entrega rechazada. ${error.message}`);
    return null;
  }
}

/** El evaluador no sabe qué versión de las instrucciones produjo la entrega ni qué respuesta se espera. */
async function ask(item: EvalCase, delivery: string, { lab }: Bench): Promise<ReadonlyMap<string, string>> {
  const questions = judged(item).map(({ id, question }) => ({ id, question }));
  if (questions.length === 0) return new Map();
  try {
    const { answers } = await lab.inProject(null, (cwd) =>
      lab.agents().ask('judge', { delivery, questions }, cwd, (output) => answersProblem(output.answers, questions, delivery)),
    );
    return new Map(answers.map(({ id, answer }) => [id, answer]));
  } catch (error) {
    // Sin una respuesta con cita real, la comprobación cuenta como no cumplida.
    if (error instanceof InvalidDelivery) return new Map();
    throw error;
  }
}

/** Antes de creerle al evaluador, se le dan entregas cuya respuesta ya se conoce. */
export async function calibrationProblem(item: EvalCase, bench: Bench): Promise<string | null> {
  const wrong = await Promise.all(
    item.samples.map(async ({ delivery, answers }) => {
      const given = await ask(item, textOf(delivery), bench);
      return Object.keys(answers).filter((id) => given.get(id) !== answers[id]);
    }),
  );
  const ids = [...new Set(wrong.flat())];
  return ids.length === 0 ? null : `El evaluador se equivocó con una respuesta conocida: ${ids.join(', ')}`;
}

export async function measure(items: readonly EvalCase[], changes: ReadonlyMap<string, string>, bench: Bench): Promise<Score> {
  const score: Record<string, number> = {};
  const agents = bench.lab.agents(changes);
  for (const item of items) {
    // Entre casos se revisa el gasto; las repeticiones de un caso corren a la vez.
    if (agents.spentUsd() >= bench.config.limits.usdPerSession) throw new Error(`Se alcanzó el tope de ${bench.config.limits.usdPerSession} USD de esta sesión. No se cambió nada.`);
    const runs = await Promise.all(Array.from({ length: REPEATS }, () => once(item, agents, bench)));
    for (const { id } of item.checks) score[`${item.name}/${id}`] = runs.filter((passed) => passed.has(id)).length;
    bench.log(`  ${item.name}: ${item.checks.map(({ id }) => `${id} ${score[`${item.name}/${id}`] ?? 0}/${REPEATS}`).join(', ')}`);
  }
  return score;
}

async function once(item: EvalCase, agents: Agents, bench: Bench): Promise<ReadonlySet<string>> {
  const delivery = await attempt(item, agents, bench);
  if (delivery === null) return new Set();
  const answers = await ask(item, textOf(delivery), bench);
  const passed = item.checks.filter((check) => (check.kind === 'program' ? passesProgram(check, delivery) : answers.get(check.id) === check.expect));
  return new Set(passed.map(({ id }) => id));
}

/**
 * Mide un agente, propone un cambio a sus instrucciones y lo prueba en los mismos casos y en otros que quien lo escribió no vio.
 * Devuelve una propuesta para la persona, o null si no hace falta o ninguna sirvió.
 */
export async function improve(step: Measured, bench: Bench): Promise<Improvement | null> {
  const { lab, log } = bench;
  const cases = await lab.cases(step);
  const practice = cases.filter(({ reserved }) => !reserved);
  if (practice.length === 0 || practice.length === cases.length) throw new Error(`${step} necesita al menos un caso de práctica y uno reservado.`);
  log('Evaluador: comprueba sus propias respuestas');
  for (const item of cases) {
    const problem = await calibrationProblem(item, bench);
    if (problem !== null) throw new Error(`${item.name}: ${problem}. No se midió nada.`);
  }
  const files = await lab.instructions(step);
  log(`Mide las instrucciones de hoy, ${REPEATS} veces por caso`);
  const before = await measure(cases, new Map(), bench);
  const failures = describe(practice, before);
  if (failures.length === 0) {
    log(failing(before).length === 0 ? 'Pasó todos los casos. No hay nada que corregir.' : 'Solo falla en casos reservados. Hace falta un caso de práctica nuevo que muestre ese error.');
    return null;
  }
  if (!failsClearly(only(practice, before))) {
    log(`Solo falló alguna repetición suelta, y puede ser casualidad. No se cambia nada:\n${failures.join('\n')}`);
    return null;
  }
  return search(step, { cases, practice, files, before, failures }, bench);
}

const only = (items: readonly EvalCase[], score: Score): Score =>
  Object.fromEntries(Object.entries(score).filter(([key]) => items.some(({ name }) => key.startsWith(`${name}/`))));

const describe = (items: readonly EvalCase[], score: Score): string[] =>
  items.flatMap(({ name, request, checks }) =>
    checks
      .filter(({ id }) => (score[`${name}/${id}`] ?? 0) < REPEATS)
      .map(({ id, says }) => `Pedido: «${request}». Se esperaba: ${says}. Lo cumplió ${score[`${name}/${id}`] ?? 0} de ${REPEATS} veces.`),
  );

interface Search {
  readonly cases: readonly EvalCase[];
  readonly practice: readonly EvalCase[];
  readonly files: ReadonlyMap<string, string>;
  readonly before: Score;
  readonly failures: string[];
}

async function search(step: Measured, { cases, practice, files, before, failures }: Search, bench: Bench): Promise<Improvement | null> {
  const { lab, log } = bench;
  const reserved = cases.filter((item) => item.reserved);
  const rejected: string[] = [];
  for (let number = 1; number <= ATTEMPTS; number++) {
    log(`Evaluador: propone un cambio (intento ${number} de ${ATTEMPTS})`);
    const input = { files: [...files].map(([file, text]) => ({ file, text })), failures, rejected };
    const draft = await lab.inProject(null, (cwd) => lab.agents().ask('improve', input, cwd, ({ edits }) => editsProblem(files, edits)));
    const changed = applyEdits(files, draft.edits);
    // Primero la práctica: si ahí no mejora, no se gasta en los reservados.
    const tried = await measure(practice, changed, bench);
    let reason = verdict(only(practice, before), tried);
    let after = tried;
    if (reason === null) {
      after = { ...tried, ...(await measure(reserved, changed, bench)) };
      reason = verdict(before, after);
    }
    if (reason === null) {
      const improvement = { ...draft, id: `M${String((await lab.improvements()).length + 1).padStart(3, '0')}`, step, before, after, accepted: null, reason: null };
      await lab.saveImprovement(improvement);
      return improvement;
    }
    log(`  descartado: ${reason}`);
    rejected.push(`${draft.edits.map(({ file, replace }) => `${file}: ${replace}`).join('\n')}\nMotivo: ${reason}`);
  }
  log('Ningún cambio mejoró sin empeorar algo. Las instrucciones quedan como estaban.');
  return null;
}

function editsProblem(files: ReadonlyMap<string, string>, edits: Improvement['edits']): string | null {
  try {
    applyEdits(files, edits);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Solo una persona llega aquí. Si las instrucciones cambiaron desde que se midió, el cambio ya no aplica. */
export async function settle(improvement: Improvement, answer: { readonly accept: true } | { readonly accept: false; readonly correction: string }, { lab }: Bench): Promise<void> {
  if (answer.accept) await lab.writeInstructions(applyEdits(await lab.instructions(improvement.step), improvement.edits));
  await lab.saveImprovement({ ...improvement, accepted: answer.accept, reason: answer.accept ? null : answer.correction });
}
