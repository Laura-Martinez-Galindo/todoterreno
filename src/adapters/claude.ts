import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../core/config.ts';
import type { Session } from '../core/health.ts';
import { InvalidDelivery, type Output, type StepName, STEPS } from '../core/handoffs.ts';
import { inputText } from '../core/input-text.ts';
import { resourcesText } from '../core/equipment.ts';
import { PlanLimit } from '../core/plan-limit.ts';
import { assertBudget, retryText } from '../core/prompt.ts';
import { type Taste, tastesText } from '../core/tastes.ts';
import { instructionFiles, withoutSources } from '../core/skills.ts';
import type { Browser } from '../workflow/open-app.ts';
import type { Agents } from '../workflow/ports.ts';
import { selfCheckNote } from '../hooks/self-check.ts';
import { claudeArguments } from './arguments.ts';
import { execute } from './process.ts';
import { failureReason, planBackAt, readChars, resultOf } from './stream.ts';

/** El cambio y el dibujo escogido los entrega la fábrica, pero son código: no cuentan como papeles. */
const codeIn = (input: object): number => [...('changes' in input ? [input.changes] : []), ...('screen' in input ? [input.screen] : [])].reduce<number>((total, part) => total + (typeof part === 'string' ? part.length : 0), 0);
/**
 * Lo propio del rol, del paso y sus skills, y al final las reglas de todos.
 * `changes` reemplaza archivos en memoria para medir unas instrucciones antes de guardarlas.
 */
export async function loadInstructions(engine: string, step: StepName, changes: ReadonlyMap<string, string> = new Map(), input: object = {}): Promise<string> {
  const { role } = STEPS[step];
  const own = `agents/${role}.${step}.md`;
  const load = async (file: string): Promise<string> => {
    const text = changes.get(file) ?? (await readFile(join(engine, file), 'utf8').catch((error: unknown) => {
      if (file === own) return '';
      throw error;
    }));
    return withoutSources(text);
  };
  return (await Promise.all([...instructionFiles(role, step, input), 'agents/_comun.md'].map(load))).filter((part) => part !== '').join('\n\n');
}

/** Que se acabe el plan no es un fallo del paso: se puede esperar y repetir. */
function failure(stdout: string, reason: string): Error {
  const back = planBackAt(stdout);
  return back === null ? new Error(reason) : new PlanLimit(back);
}

/** Gasto de la sesión, compartido por todas las versiones de instrucciones que se estén midiendo. */
interface Meter {
  usd: number;
}

interface Options {
  readonly changes?: ReadonlyMap<string, string> | undefined;
  readonly meter?: Meter;
  /** Guarda lo que costó y leyó cada sesión. */
  readonly record?: (session: Session) => Promise<void>;
  /** Lo que la persona ya pidió siempre. Cada paso recibe solo lo suyo. */
  readonly tastes?: () => Promise<readonly Taste[]>;
}

interface Call {
  readonly step: StepName;
  readonly instructions: string;
  readonly prompt: string;
  /** Cuántos caracteres del pedido son código. */
  readonly code: number;
  readonly attempt: number;
  readonly cwd: string;
  readonly folders: readonly string[];
  readonly browser: Browser | undefined;
}

export function claudeAgents(config: Config, engine: string, log: (message: string) => void, { changes, meter = { usd: 0 }, record, tastes = () => Promise.resolve([]) }: Options = {}): Agents {
  async function call({ step, instructions, prompt, code, attempt, cwd, folders, browser }: Call): Promise<unknown> {
    const result = await execute(config.claude, claudeArguments(step, instructions, config, browser, folders), {
      cwd,
      input: prompt,
      timeoutMs: config.limits.minutes * 60_000,
    });
    const reply = resultOf(result.stdout);
    if (reply === undefined) throw failure(result.stdout, `El paso ${step} no devolvió una respuesta válida: ${failureReason(result.stdout, result.stderr)}`);
    meter.usd += reply.total_cost_usd;
    if (step === 'build') log(`  autocontrol: ${await selfCheckNote(cwd).catch(() => 'sin datos')}`);
    log(`  costo: ${reply.total_cost_usd.toFixed(2)} USD`);
    const { read, searched } = readChars(result.stdout);
    await record?.({
      at: new Date().toISOString(), step, role: STEPS[step].role, attempt, usd: reply.total_cost_usd,
      seconds: Math.round(reply.duration_ms / 1000), given: instructions.length + prompt.length - code, read: read + code, searched,
    });
    if (result.code !== 0 || reply.is_error) throw failure(result.stdout, `El paso ${step} falló: ${reply.result ?? 'sin detalle'}`);
    return reply.structured_output;
  }
  return {
    spentUsd: () => meter.usd,
    async ask(step, input, cwd, reject, browser) {
      const instructions = await loadInstructions(engine, step, changes, input);
      const task = [inputText(step, input), tastesText(await tastes(), step, input), resourcesText(config, STEPS[step].role)].filter((part) => part !== null).join('\n\n');
      assertBudget(`Instrucciones de ${step}`, instructions, config.limits.instructionChars);
      assertBudget(`Entrada de ${step}`, task, config.limits.inputChars);
      const folders = 'folders' in input ? input.folders : [];
      let prompt = task;
      let problem = '';
      // Una entrega inválida se devuelve con el motivo. La tercera oportunidad es solo para quien corrigió lo anterior y falló en otra cosa.
      for (let attempt = 1; attempt <= 3; attempt++) {
        const reply = await call({ step, instructions, prompt, code: codeIn(input), attempt, cwd, folders, browser });
        const parsed = STEPS[step].delivers.safeParse(reply);
        const output = parsed.data as Output<typeof step>;
        const reason = parsed.success ? ((await reject?.(output)) ?? null) : z.prettifyError(parsed.error);
        if (reason === null) return output;
        log(`  devuelta: ${reason}`);
        if (reason === problem) break;
        problem = reason;
        prompt = retryText(task, reply, problem);
      }
      throw new InvalidDelivery(`La entrega de ${step} no sirve: ${problem}`);
    },
  };
}
