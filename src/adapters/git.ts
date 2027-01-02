import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import type { Repository, Workspace } from '../workflow/ports.ts';
import { requireIdentity } from './identity.ts';
import { execute } from './process.ts';

export async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await execute('git', args, { cwd });
  if (result.code !== 0) throw new Error(`git ${args[0] ?? ''}: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout;
}

const names = (output: string) => output.split('\0').filter((name) => name !== '');

export async function isMerged(repo: string, commit: string): Promise<boolean> {
  return (await execute('git', ['merge-base', '--is-ancestor', commit, 'HEAD'], { cwd: repo })).code === 0;
}

export const gitRepository = (repo: string): Repository => ({
  head: async () => (await git(repo, 'rev-parse', 'HEAD')).trim(),
  keep: async (name, commit) => {
    await git(repo, 'update-ref', `refs/factory/${name}`, commit);
  },
  publish: async (id, commit) => {
    await git(repo, 'branch', '--force', `factory/${id}`, commit);
  },
  changedBetween: async (from, to) => names(await git(repo, 'diff', '--name-only', '--no-renames', '-z', from, to)),
  advance: async (commit) => {
    await git(repo, 'merge', '--ff-only', commit);
  },
});

const files: Pick<Workspace, 'place' | 'read' | 'before'> = {
  before: async (cwd, file) => (await execute('git', ['show', `HEAD:${file}`], { cwd })).stdout,
  read: (cwd, file) => readFile(join(cwd, file), 'utf8'),
  async place(cwd, file, text) {
    await mkdir(dirname(join(cwd, file)), { recursive: true });
    await writeFile(join(cwd, file), text);
  },
};

/** Lo que hizo ese commit y nadie más cambió después. */
async function resume(cwd: string, commit: string, only?: string): Promise<void> {
  const base = (await git(cwd, 'merge-base', 'HEAD', commit)).trim();
  const between = async (to: string): Promise<string[]> => names(await git(cwd, 'diff', '--name-only', '--no-renames', '--diff-filter=d', '-z', base, to));
  const moved = new Set(await between('HEAD'));
  const own = (await between(commit)).filter((file) => !moved.has(file) && (only === undefined || file === only));
  if (own.length > 0) await git(cwd, 'checkout', commit, '--', ...own);
}

export async function gitWorkspace(repo: string, folder = tmpdir()): Promise<Workspace> {
  const root = await mkdtemp(join(folder, 'factory-'));
  const opened: string[] = [];
  let count = 0;
  const inside = (cwd: string, file: string): string | null => {
    const path = resolve(cwd, file);
    return path.startsWith(cwd + sep) ? path : null;
  };
  return {
    async open(commit) {
      const path = join(root, String(++count));
      await git(repo, 'worktree', 'add', '--detach', path, commit);
      opened.push(path);
      return path;
    },
    empty: () => mkdtemp(join(root, 'empty-')),
    async changed(cwd) {
      await git(cwd, 'add', '-A');
      return names(await git(cwd, 'diff', '--cached', '--name-only', '--no-renames', '-z', 'HEAD'));
    },
    async commit(cwd, message) {
      await requireIdentity(cwd);
      await git(cwd, 'commit', '--no-verify', '-m', message);
      return (await git(cwd, 'rev-parse', 'HEAD')).trim();
    },
    async combine(cwd, first, ...others) {
      await requireIdentity(cwd);
      await git(cwd, 'reset', '--hard', first);
      await git(cwd, 'clean', '-fd');
      for (const other of others) await git(cwd, 'merge', '--no-verify', '--no-edit', other);
      return (await git(cwd, 'rev-parse', 'HEAD')).trim();
    },
    async bring(cwd, commit, files) {
      await git(cwd, 'checkout', commit, '--', ...files);
    },
    async replaceLine(cwd, file, line, text) {
      const lines = (await readFile(join(cwd, file), 'utf8')).split('\n');
      lines[line - 1] = text;
      await writeFile(join(cwd, file), lines.join('\n'));
    },
    async discard(cwd, files) {
      await git(cwd, 'restore', '--source=HEAD', '--staged', '--worktree', '--', ...files);
    },
    diff: (from, to) => git(repo, 'diff', from, to),
    async contains(cwd, files, text) {
      const contents = await Promise.all(files.map((file) => readFile(join(cwd, file), 'utf8').catch(() => '')));
      return contents.some((content) => content.includes(text));
    },
    ...files,
    resume,
    async exists(cwd, file) {
      const path = inside(cwd, file.replace(/:\d+(-\d+)?$/, ''));
      return path !== null && access(path).then(() => true, () => false);
    },
    async close() {
      for (const path of opened) await git(repo, 'worktree', 'remove', '--force', path);
      await rm(root, { recursive: true, force: true });
    },
  };
}
