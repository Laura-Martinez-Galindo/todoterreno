#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { claudeAgents } from './adapters/claude.ts';
import { shellCommands } from './adapters/commands.ts';
import { changedBetween, git, gitWorkspace } from './adapters/git.ts';
import * as store from './adapters/store.ts';
import { ticketRisk } from './core/policy.ts';
import { ticketText } from './core/prompt.ts';
import { requireGuard } from './workflow/close-ticket.ts';
import { runTicket } from './workflow/run-ticket.ts';

const HELP = `Uso: npm run factory -- <comando>

  plan "<pedido>"            Un agente propone tickets a partir de un pedido
  plan --spec <archivo>      Lo mismo, a partir de una especificación
  approve <ticket>           Tú lees y apruebas un ticket
  run <ticket>               La fábrica lo construye y lo comprueba
  close <ticket> [--guard <archivo>]   Lo cierras después de integrarlo`;

const log = (message: string) => {
  console.log(message);
};
const rolesDir = join(import.meta.dirname, '..', 'agents');

async function context() {
  const repo = (await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim();
  const base = (await git(repo, 'rev-parse', 'HEAD')).trim();
  return { repo, base, config: await store.loadConfig(repo, base) };
}

async function plan(request: string | undefined, spec: string | undefined): Promise<void> {
  const { repo, config } = await context();
  const task = spec === undefined ? request : await readFile(join(repo, spec), 'utf8');
  if (task === undefined) throw new Error('Falta el pedido o --spec.');
  const drafts = await claudeAgents(config, rolesDir, log).plan(task, repo);
  for (const ticket of await store.saveTickets(repo, drafts, spec ?? null)) {
    log(`${ticket.id} (riesgo ${ticketRisk(ticket, config.risk)}): ${ticket.title}`);
  }
}

async function approve(id: string): Promise<void> {
  if (!process.stdin.isTTY) throw new Error('Solo una persona puede aprobar, desde una terminal interactiva.');
  const { repo, config } = await context();
  const ticket = await store.loadTicket(repo, id);
  log(`${ticketText(ticket)}\n\nRiesgo: ${ticketRisk(ticket, config.risk)}\n`);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`Escribe ${id} para aprobarlo: `);
  terminal.close();
  if (answer.trim() !== id) throw new Error('No se aprobó.');
  await store.saveApproval(repo, ticket);
  log('Aprobado.');
}

async function run(id: string): Promise<void> {
  const { repo, base, config } = await context();
  const ticket = await store.loadTicket(repo, id);
  await store.requireApproval(repo, ticket);
  const result = await runTicket(
    { ticket, base },
    {
      config,
      agents: claudeAgents(config, rolesDir, log),
      workspace: await gitWorkspace(repo),
      commands: shellCommands(config.limits.minutes),
      log,
    },
  );
  await store.saveRun(repo, result);
  if (result.status === 'stopped') throw new Error([`Detenido: ${result.reason}`, ...result.failures.slice(-1)].join('\n\n'));
  log(`Listo para tu revisión: ${result.branch ?? ''} (${result.failures.length} fallo(s) corregidos en el camino)`);
}

async function close(id: string, guard: string | undefined): Promise<void> {
  const { repo, base, config } = await context();
  const result = await store.loadRun(repo, id);
  requireGuard(result, guard ?? null, await changedBetween(repo, result.base, base), config.paths.guards);
  log(`${id} cerrado.`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { spec: { type: 'string' }, guard: { type: 'string' } },
  });
  const [command, target] = positionals;
  if (command === 'plan') return plan(target, values.spec);
  if (target === undefined) {
    log(HELP);
    return;
  }
  if (command === 'approve') return approve(target);
  if (command === 'run') return run(target);
  if (command === 'close') return close(target, values.guard);
  log(HELP);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
