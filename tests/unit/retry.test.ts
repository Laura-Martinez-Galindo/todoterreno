import assert from 'node:assert/strict';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { claudeAgents } from '../../src/adapters/claude.ts';
import { criteriaProblem } from '../../src/core/plan-check.ts';
import { config, ticketDraft } from '../support.ts';

const engine = join(import.meta.dirname, '..', '..');

/** Corre el ciclo de devoluciones con un Claude de mentira que siempre entrega lo mismo. */
async function deliver(reasons: readonly (string | null)[]) {
  const cwd = await mkdtemp(join(tmpdir(), 'factory-claude-'));
  const claude = join(cwd, 'claude');
  await writeFile(claude, `#!/bin/sh\ncat > /dev/null\necho '{"type":"result","is_error":false,"total_cost_usd":0.1,"structured_output":{"answers":[]}}'\n`);
  await chmod(claude, 0o755);
  const logs: string[] = [];
  let count = 0;
  const agents = claudeAgents({ ...config, claude }, engine, (message) => logs.push(message));
  const result = agents.ask('judge', { delivery: 'x', questions: [{ id: 'a', question: '¿?' }] }, cwd, () => reasons[count++] ?? null);
  await result.catch(() => undefined);
  return { result, sessions: () => count, logs };
}

test('una entrega devuelta tiene otra oportunidad solo si corrigió lo anterior', { skip: process.platform === 'win32' }, async () => {
  const better = await deliver(['falta A', 'falta B', null]);
  await better.result;
  assert.equal(better.sessions(), 3);
  assert.ok(better.logs.includes('  devuelta: falta B'));
  const stuck = await deliver(['falta A', 'falta A', null]);
  await assert.rejects(stuck.result, /no sirve: falta A/);
  assert.equal(stuck.sessions(), 2);
  const endless = await deliver(['falta A', 'falta B', 'falta C', null]);
  await assert.rejects(endless.result, /falta C/);
});

test('un ticket se devuelve con todos sus problemas juntos', () => {
  const [criterion] = ticketDraft.criteria;
  assert.ok(criterion !== undefined);
  const problem = criteriaProblem({ criteria: Array.from({ length: 6 }, (_, index) => ({ ...criterion, id: `C${index + 1}`, then: 'Carga rápido' })), misuse: (['ajeno', 'repetido', 'invalido', 'cortado', 'expuesto', 'exceso'] as const).map((kind) => ({ kind, criterion: null, why: 'No aplica' })) });
  assert.match(problem ?? '', /C1 usa[^]*\nC2 usa[^]*tope es 5/);
});
