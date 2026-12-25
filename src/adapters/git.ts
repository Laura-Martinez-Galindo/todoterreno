import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Workspace } from '../workflow/ports.ts';
import { execute } from './process.ts';

export async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await execute('git', args, { cwd });
  if (result.code !== 0) throw new Error(`git ${args[0] ?? ''}: ${result.stderr.trim()}`);
  return result.stdout;
}

const names = (output: string) => output.split('\0').filter((name) => name !== '');

export const changedBetween = async (cwd: string, from: string, to: string): Promise<string[]> =>
  names(await git(cwd, 'diff', '--name-only', '--no-renames', '-z', from, to));

export async function gitWorkspace(repo: string): Promise<Workspace> {
  const root = await mkdtemp(join(tmpdir(), 'factory-'));
  const opened: string[] = [];
  return {
    async open(name, commit) {
      const path = join(root, name);
      await git(repo, 'worktree', 'add', '--detach', path, commit);
      opened.push(path);
      return path;
    },
    async changed(cwd) {
      await git(cwd, 'add', '-A');
      return names(await git(cwd, 'diff', '--cached', '--name-only', '--no-renames', '-z', 'HEAD'));
    },
    async commit(cwd, message) {
      await git(cwd, 'commit', '--no-verify', '-m', message);
      return (await git(cwd, 'rev-parse', 'HEAD')).trim();
    },
    async combine(cwd, first, second) {
      await git(cwd, 'reset', '--hard', first);
      await git(cwd, 'clean', '-fd');
      await git(cwd, 'merge', '--no-verify', '--no-edit', second);
      return (await git(cwd, 'rev-parse', 'HEAD')).trim();
    },
    diff: (cwd, base) => git(cwd, 'diff', base, 'HEAD'),
    async publish(ticketId, commit) {
      const branch = `factory/${ticketId}`;
      await git(repo, 'branch', branch, commit);
      return branch;
    },
    async close() {
      for (const path of opened) await git(repo, 'worktree', 'remove', '--force', path);
      await rm(root, { recursive: true, force: true });
    },
  };
}
