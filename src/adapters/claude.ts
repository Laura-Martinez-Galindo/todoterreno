import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../core/config.ts';
import { InvalidDelivery, inputText, type Output, type StepName, STEPS } from '../core/handoffs.ts';
import { editRules } from '../core/policy.ts';
import { assertBudget, retryText } from '../core/prompt.ts';
import { instructionFiles, withoutSources } from '../core/skills.ts';
import type { Agents, Browser } from '../workflow/ports.ts';
import { execute } from './process.ts';

const READ = ['Read', 'Glob', 'Grep'];
const TOOLS = { web: ['WebSearch', 'WebFetch'], read: READ, edit: [...READ, 'Edit', 'Write'] } as const;

const envelope = z.object({
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  total_cost_usd: z.number().default(0),
});

/** Ningún rol recibe terminal: los comandos conocidos los ejecuta el programa. */
export function claudeArguments(step: StepName, instructions: string, config: Config, browser?: Browser, folders: readonly string[] = []): string[] {
  const { role, tools, delivers } = STEPS[step];
  const names = TOOLS[tools].join(',');
  const edits = editRules(folders);
  // Editar no se permite a secas: solo en las carpetas de este paso.
  const allowed = [...(tools === 'edit' ? [...READ, ...edits.allow] : TOOLS[tools]), ...(browser?.tools ?? [])].join(',');
  return [
    '--print', '--output-format', 'json', '--no-session-persistence',
    '--restricted', '--strict-mcp-config', '--permission-prompts', 'none',
    '--permission-mode', 'default',
    '--tools', names, '--allowedTools', allowed,
    ...(tools === 'edit' ? ['--disallowedTools', edits.deny.join(',')] : []),
    ...(browser === undefined ? [] : ['--mcp-config', browser.configFile]),
    '--model', config.agents[role].model,
    '--max-budget-usd', String(config.agents[role].maxUsd),
    '--append-system-prompt', instructions,
    '--json-schema', JSON.stringify(z.toJSONSchema(delivers, { target: 'draft-7' })),
  ];
}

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

/** Gasto de la sesión, compartido por todas las versiones de instrucciones que se estén midiendo. */
interface Meter {
  usd: number;
}

export function claudeAgents(config: Config, engine: string, log: (message: string) => void, changes?: ReadonlyMap<string, string>, meter: Meter = { usd: 0 }): Agents {
  async function call(step: StepName, instructions: string, task: string, cwd: string, folders: readonly string[], browser?: Browser): Promise<unknown> {
    const result = await execute(config.claude, claudeArguments(step, instructions, config, browser, folders), {
      cwd,
      input: task,
      timeoutMs: config.limits.minutes * 60_000,
    });
    const reply = parseEnvelope(step, result.stdout, result.stderr);
    meter.usd += reply.total_cost_usd;
    log(`  costo: ${reply.total_cost_usd.toFixed(2)} USD`);
    if (result.code !== 0 || reply.is_error) throw new Error(`El paso ${step} falló: ${reply.result ?? 'sin detalle'}`);
    return reply.structured_output;
  }
  return {
    spentUsd: () => meter.usd,
    async ask(step, input, cwd, reject, browser) {
      const instructions = await loadInstructions(engine, step, changes, input);
      const task = inputText(step, input);
      assertBudget(`Instrucciones de ${step}`, instructions, config.limits.instructionChars);
      assertBudget(`Entrada de ${step}`, task, config.limits.inputChars);
      const folders = 'folders' in input ? input.folders : [];
      let prompt = task;
      let problem = '';
      // Una entrega inválida se devuelve una vez con el motivo; la segunda detiene el paso.
      for (let attempt = 1; attempt <= 2; attempt++) {
        const reply = await call(step, instructions, prompt, cwd, folders, browser);
        const parsed = STEPS[step].delivers.safeParse(reply);
        const output = parsed.data as Output<typeof step>;
        const reason = parsed.success ? ((await reject?.(output)) ?? null) : z.prettifyError(parsed.error);
        if (reason === null) return output;
        problem = reason;
        prompt = retryText(task, reply, problem);
      }
      throw new InvalidDelivery(`La entrega de ${step} no sirve: ${problem}`);
    },
  };
}

/** El motivo que da Claude Code, como falta de saldo o de sesión; si no lo hay, el comienzo de la salida. */
export function failureReason(stdout: string, stderr: string): string {
  try {
    return envelope.parse(JSON.parse(stdout)).result ?? 'sin detalle';
  } catch {
    return (stderr || stdout).slice(0, 500);
  }
}

function parseEnvelope(step: StepName, stdout: string, stderr: string): z.infer<typeof envelope> {
  try {
    return envelope.parse(JSON.parse(stdout));
  } catch {
    throw new Error(`El paso ${step} no devolvió una respuesta válida: ${failureReason(stdout, stderr)}`);
  }
}
