import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { claudeArguments } from '../../src/adapters/claude.ts';
import { loadConfig, loadTicket, requireApproval, saveApproval, saveTickets } from '../../src/adapters/store.ts';
import { git } from '../../src/adapters/git.ts';
import { filesOutside, matches, ticketRisk } from '../../src/core/policy.ts';
import { assertBudget } from '../../src/core/prompt.ts';
import { planSchema } from '../../src/core/ticket.ts';
import { requireGuard } from '../../src/workflow/close-ticket.ts';
import type { RunResult } from '../../src/workflow/ports.ts';
import { config, newRepo, ticket } from '../support.ts';

test('los patrones no dejan salir de la carpeta permitida', () => {
  assert.equal(matches('src/a/b.ts', ['src/**']), true);
  assert.equal(matches('src/../package.json', ['src/**']), false);
  assert.equal(matches('src2/a.ts', ['src/**']), false);
  assert.equal(matches('a/b.ts', ['*.ts']), false);
  assert.deepEqual(filesOutside(['src/a.ts', 'x.ts'], ['src/**']), ['x.ts']);
});

test('una exclusión gana aunque la carpeta esté permitida', () => {
  for (const patterns of [['lib/**', '!**/*.test.ts'], ['!**/*.test.ts', 'lib/**']]) {
    assert.equal(matches('lib/auth/session.ts', patterns), true);
    assert.equal(matches('lib/auth/session.test.ts', patterns), false);
  }
  assert.equal(matches('lib/a.ts', ['!**/*.test.ts']), false);
});

test('un agente puede subir el riesgo, nunca bajarlo', () => {
  assert.equal(ticketRisk({ files: ['src/pagos/a.js'], risk: 'low' }, config.risk), 'high');
  assert.equal(ticketRisk({ files: ['README.md'], risk: 'high' }, config.risk), 'high');
  assert.equal(ticketRisk({ files: ['README.md'], risk: 'low' }, config.risk), 'low');
});

test('unas instrucciones demasiado largas no inician la sesión', () => {
  assert.throws(() => { assertBudget('Ticket', 'x'.repeat(11), 10); }, /el tope es 10/);
});

test('ningún rol recibe una terminal y solo dos pueden editar', () => {
  const tools = (role: 'planner' | 'testAuthor' | 'builder' | 'verifier') => {
    const args = claudeArguments(role, '', config, null);
    assert.ok(args.includes('--restricted'));
    return args[args.indexOf('--tools') + 1]?.split(',') ?? [];
  };
  for (const role of ['planner', 'testAuthor', 'builder', 'verifier'] as const) assert.ok(!tools(role).includes('Bash'));
  for (const role of ['planner', 'verifier'] as const) assert.ok(!tools(role).some((tool) => ['Edit', 'Write'].includes(tool)));
});

test('cambiar un ticket anula su aprobación', async () => {
  const repo = await newRepo();
  const { title, problem, criteria, outOfScope, interfaces, files, risk } = ticket;
  const [saved] = await saveTickets(repo, [{ title, problem, criteria, outOfScope, interfaces, files, risk }], null);
  assert.equal(saved?.id, 'T001');
  await assert.rejects(requireApproval(repo, ticket), /no está aprobado/);
  await saveApproval(repo, ticket);
  await requireApproval(repo, await loadTicket(repo, 'T001'));
  await assert.rejects(requireApproval(repo, { ...ticket, risk: 'medium' }), /cambió después de aprobarse/);
});

test('un ticket con fallos no se cierra sin una regla o prueba nueva', () => {
  const run: RunResult = { ticketId: 'T001', base: 'x', status: 'ready', reason: '', branch: 'b', failures: ['algo'] };
  const allowed = config.paths.guards;
  assert.throws(() => { requireGuard(run, null, [], allowed); }, /--guard/);
  assert.throws(() => { requireGuard(run, 'README.md', ['README.md'], allowed); }, /no es una regla/);
  assert.throws(() => { requireGuard(run, 'tests/a.test.ts', [], allowed); }, /no cambió/);
  requireGuard(run, 'tests/a.test.ts', ['tests/a.test.ts'], allowed);
  requireGuard({ ...run, failures: [] }, null, [], allowed);
});

test('la configuración de este repositorio es válida', async () => {
  const repo = join(import.meta.dirname, '..', '..');
  assert.ok((await loadConfig(repo, 'HEAD')).gates.length > 0);
  assert.ok((await git(repo, 'ls-files', 'agents')).includes('builder.md'));
});

test('el esquema que recibe Claude usa un dialecto que acepta', () => {
  const args = claudeArguments('planner', '', config, planSchema);
  assert.match(args[args.indexOf('--json-schema') + 1] ?? '', /draft-07/);
});
