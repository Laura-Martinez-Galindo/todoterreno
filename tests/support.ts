import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { shellCommands } from '../src/adapters/commands.ts';
import { git, gitWorkspace } from '../src/adapters/git.ts';
import { configSchema } from '../src/core/config.ts';
import type { Finding, Ticket } from '../src/core/ticket.ts';
import type { RunResult } from '../src/workflow/ports.ts';
import { runTicket } from '../src/workflow/run-ticket.ts';

export const config = configSchema.parse({
  claude: 'claude',
  setup: null,
  gates: [{ name: 'sintaxis', run: 'node --check src/index.js' }],
  acceptance: 'node --test "tests/acceptance/**/*.test.js"',
  paths: { builder: ['src/**'], testAuthor: ['tests/acceptance/**'], guards: ['tests/**', 'eslint.config.js'] },
  risk: { high: ['src/pagos/**'], medium: ['src/**'] },
  limits: { attempts: 3, instructionChars: 12_000, specChars: 60_000, minutes: 1 },
  agents: {
    planner: { model: 'opus', maxUsd: 1 },
    testAuthor: { model: 'opus', maxUsd: 1 },
    builder: { model: 'sonnet', maxUsd: 1 },
    verifier: { model: 'opus', maxUsd: 1 },
  },
});

export const ticket: Ticket = {
  id: 'T001',
  title: 'Sumar dos números',
  problem: 'Hace falta una función que sume dos números.',
  criteria: [{ id: 'C1', text: 'sum(2, 3) devuelve 5' }],
  outOfScope: [],
  interfaces: ['src/sum.js exporta sum(a, b)'],
  files: ['src/sum.js'],
  risk: 'low',
  spec: null,
};

export const RIGHT = 'export const sum = (a, b) => a + b;\n';
export const WRONG = 'export const sum = (a, b) => a - b;\n';
const ACCEPTANCE = `import assert from 'node:assert/strict';
import test from 'node:test';
import { sum } from '../../src/sum.js';
test('C1: suma', () => assert.equal(sum(2, 3), 5));
`;

type Files = Readonly<Record<string, string>>;

export interface Script {
  readonly tests?: Files;
  /** Lo que escribe el constructor en cada intento; repite el último. */
  readonly builds: readonly Files[];
  readonly findings?: readonly Finding[][];
  readonly acceptance?: string;
  readonly gate?: string;
}

async function write(root: string, files: Files): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

export async function newRepo(): Promise<string> {
  const repo = await mkdtemp(join(tmpdir(), 'factory-test-'));
  await git(repo, 'init', '-q', '-b', 'main');
  await git(repo, 'config', 'user.email', 'test@example.test');
  await git(repo, 'config', 'user.name', 'Test');
  await write(repo, { 'package.json': '{"type":"module"}\n', 'src/index.js': 'export {};\n' });
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', 'inicio');
  return repo;
}

export interface Outcome {
  readonly repo: string;
  readonly result: RunResult;
  readonly builderTasks: string[];
  readonly builderSawTests: boolean;
}

/** Flujo real con git y comandos reales; solo los agentes siguen un guion. */
export async function runScript(script: Script): Promise<Outcome> {
  const repo = await newRepo();
  const builderTasks: string[] = [];
  let builderSawTests = false;
  let reviews = 0;
  const result = await runTicket(
    { ticket, base: (await git(repo, 'rev-parse', 'HEAD')).trim() },
    {
      config: { ...config, acceptance: script.acceptance ?? config.acceptance, gates: [{ name: 'control', run: script.gate ?? 'node --check src/index.js' }] },
      workspace: await gitWorkspace(repo),
      commands: shellCommands(1),
      log: () => undefined,
      agents: {
        async edit(role, task, cwd) {
          if (role === 'testAuthor') {
            await write(cwd, script.tests ?? { 'tests/acceptance/sum.test.js': ACCEPTANCE });
            return;
          }
          builderSawTests ||= await readFile(join(cwd, 'tests/acceptance/sum.test.js')).then(() => true, () => false);
          await write(cwd, script.builds[Math.min(builderTasks.length, script.builds.length - 1)] ?? {});
          builderTasks.push(task);
        },
        verify: () => Promise.resolve([...(script.findings?.[reviews++] ?? [])]),
      },
    },
  );
  return { repo, result, builderTasks, builderSawTests };
}
