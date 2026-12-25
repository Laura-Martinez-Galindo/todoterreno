import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config, Role } from '../core/config.ts';
import { assertBudget } from '../core/prompt.ts';
import { planSchema, reportSchema, type TicketDraft } from '../core/ticket.ts';
import type { Agents } from '../workflow/ports.ts';
import { execute } from './process.ts';

const READ = ['Read', 'Glob', 'Grep'];
const TOOLS: Record<Role, readonly string[]> = {
  planner: READ,
  testAuthor: [...READ, 'Edit', 'Write'],
  builder: [...READ, 'Edit', 'Write'],
  verifier: READ,
};

const envelope = z.object({
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  total_cost_usd: z.number().default(0),
});

/** Ningún rol recibe Bash: los comandos conocidos los ejecuta el programa. */
export function claudeArguments(role: Role, instructions: string, config: Config, schema: z.ZodType | null): string[] {
  const tools = TOOLS[role].join(',');
  return [
    '--print', '--output-format', 'json', '--no-session-persistence',
    '--restricted', '--strict-mcp-config', '--permission-prompts', 'none',
    '--permission-mode', 'acceptEdits',
    '--tools', tools, '--allowedTools', tools,
    '--model', config.agents[role].model,
    '--max-budget-usd', String(config.agents[role].maxUsd),
    '--append-system-prompt', instructions,
    ...(schema === null ? [] : ['--json-schema', JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' }))]),
  ];
}

interface ClaudeAgents extends Agents {
  plan(task: string, cwd: string): Promise<TicketDraft[]>;
}

export function claudeAgents(config: Config, rolesDir: string, log: (message: string) => void): ClaudeAgents {
  async function ask(role: Role, task: string, cwd: string, schema: z.ZodType | null): Promise<unknown> {
    const instructions = await readFile(join(rolesDir, `${role}.md`), 'utf8');
    // La especificación solo la lee el planificador; los demás roles reciben un ticket corto.
    if (role === 'planner') assertBudget('Especificación', task, config.limits.specChars);
    const fixed = role === 'planner' || role === 'verifier' ? instructions : instructions + task;
    assertBudget(`Instrucciones de ${role}`, fixed, config.limits.instructionChars);
    const result = await execute(config.claude, claudeArguments(role, instructions, config, schema), {
      cwd,
      input: task,
      timeoutMs: config.limits.minutes * 60_000,
    });
    const reply = parseEnvelope(role, result.stdout, result.stderr);
    log(`  costo: ${reply.total_cost_usd.toFixed(2)} USD`);
    if (result.code !== 0 || reply.is_error) throw new Error(`El agente ${role} falló: ${reply.result ?? 'sin detalle'}`);
    return reply.structured_output;
  }
  return {
    plan: async (task, cwd) => planSchema.parse(await ask('planner', task, cwd, planSchema)).tickets,
    edit: async (role, task, cwd) => {
      await ask(role, task, cwd, null);
    },
    verify: async (task, cwd) => reportSchema.parse(await ask('verifier', task, cwd, reportSchema)).findings,
  };
}

function parseEnvelope(role: Role, stdout: string, stderr: string): z.infer<typeof envelope> {
  try {
    return envelope.parse(JSON.parse(stdout));
  } catch {
    throw new Error(`El agente ${role} no devolvió una respuesta válida: ${(stderr || stdout).slice(0, 500)}`);
  }
}
