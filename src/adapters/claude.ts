import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../core/config.ts';
import { inputText, type Output, type StepName, STEPS } from '../core/handoffs.ts';
import { assertBudget } from '../core/prompt.ts';
import type { Agents } from '../workflow/ports.ts';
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
export function claudeArguments(step: StepName, instructions: string, config: Config): string[] {
  const { role, tools, delivers } = STEPS[step];
  const names = TOOLS[tools].join(',');
  return [
    '--print', '--output-format', 'json', '--no-session-persistence',
    '--restricted', '--strict-mcp-config', '--permission-prompts', 'none',
    '--permission-mode', 'acceptEdits',
    '--tools', names, '--allowedTools', names,
    '--model', config.agents[role].model,
    '--max-budget-usd', String(config.agents[role].maxUsd),
    '--append-system-prompt', instructions,
    '--json-schema', JSON.stringify(z.toJSONSchema(delivers, { target: 'draft-7' })),
  ];
}

/** Las instrucciones comunes del rol más las de este paso, si el rol hace varios. */
export async function loadInstructions(agentsDir: string, step: StepName): Promise<string> {
  const { role } = STEPS[step];
  const common = await readFile(join(agentsDir, `${role}.md`), 'utf8');
  const own = await readFile(join(agentsDir, `${role}.${step}.md`), 'utf8').catch(() => '');
  return `${common}\n${own}`.trim();
}

export function claudeAgents(config: Config, agentsDir: string, log: (message: string) => void): Agents {
  let spent = 0;
  async function call(step: StepName, instructions: string, task: string, cwd: string): Promise<unknown> {
    const result = await execute(config.claude, claudeArguments(step, instructions, config), {
      cwd,
      input: task,
      timeoutMs: config.limits.minutes * 60_000,
    });
    const reply = parseEnvelope(step, result.stdout, result.stderr);
    spent += reply.total_cost_usd;
    log(`  costo: ${reply.total_cost_usd.toFixed(2)} USD`);
    if (result.code !== 0 || reply.is_error) throw new Error(`El paso ${step} falló: ${reply.result ?? 'sin detalle'}`);
    return reply.structured_output;
  }
  return {
    spentUsd: () => spent,
    async ask(step, input, cwd, reject) {
      const instructions = await loadInstructions(agentsDir, step);
      const task = inputText(step, input);
      assertBudget(`Instrucciones de ${step}`, instructions, config.limits.instructionChars);
      assertBudget(`Entrada de ${step}`, task, config.limits.inputChars);
      let problem = '';
      // Una entrega inválida se devuelve una vez con el motivo; la segunda detiene el paso.
      for (let attempt = 1; attempt <= 2; attempt++) {
        const reply = await call(step, instructions, problem === '' ? task : `${task}\n\n## Tu entrega anterior no sirve\n${problem}`, cwd);
        const parsed = STEPS[step].delivers.safeParse(reply);
        if (!parsed.success) {
          problem = z.prettifyError(parsed.error);
          continue;
        }
        const output = parsed.data as Output<typeof step>;
        const reason = (await reject?.(output)) ?? null;
        if (reason === null) return output;
        problem = reason;
      }
      throw new Error(`La entrega de ${step} no sirve: ${problem}`);
    },
  };
}

function parseEnvelope(step: StepName, stdout: string, stderr: string): z.infer<typeof envelope> {
  try {
    return envelope.parse(JSON.parse(stdout));
  } catch {
    throw new Error(`El paso ${step} no devolvió una respuesta válida: ${(stderr || stdout).slice(0, 500)}`);
  }
}
