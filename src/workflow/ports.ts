import type { Role } from '../core/config.ts';
import type { Finding, Ticket } from '../core/ticket.ts';

interface CommandResult {
  readonly ok: boolean;
  readonly output: string;
}

export interface Agents {
  edit(role: Extract<Role, 'testAuthor' | 'builder'>, task: string, cwd: string): Promise<void>;
  verify(task: string, cwd: string): Promise<Finding[]>;
}

export interface Workspace {
  /** Copia aislada del repositorio en el commit indicado. */
  open(name: string, commit: string): Promise<string>;
  changed(cwd: string): Promise<string[]>;
  commit(cwd: string, message: string): Promise<string>;
  /** Deja en cwd la unión de ambos commits. */
  combine(cwd: string, first: string, second: string): Promise<string>;
  diff(cwd: string, base: string): Promise<string>;
  publish(ticketId: string, commit: string): Promise<string>;
  close(): Promise<void>;
}

export interface Commands {
  run(command: string, cwd: string): Promise<CommandResult>;
}

export interface Job {
  readonly ticket: Ticket;
  readonly base: string;
}

export interface RunResult {
  readonly ticketId: string;
  readonly base: string;
  readonly status: 'ready' | 'stopped';
  readonly reason: string;
  readonly branch: string | null;
  /** Fallos que las reglas o el verificador encontraron en el camino. */
  readonly failures: readonly string[];
}
