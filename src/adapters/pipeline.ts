import { parse } from 'yaml';
import type { Config } from '../core/config.ts';
import { missingGates, projectCommands } from '../core/release.ts';
import { git } from './git.ts';

export function parseWorkflow(source: string): unknown {
  try {
    return parse(source);
  } catch {
    return null;
  }
}

/** Controles de este computador que los archivos de GitHub, en el último commit, todavía no corren. */
export async function missingInGitHub(repo: string, config: Config): Promise<string[]> {
  if (config.release === null) return [];
  const files = (await git(repo, 'ls-tree', '-r', '--name-only', '-z', 'HEAD', '.github/workflows/')).split('\0').filter((name) => /\.ya?ml$/.test(name));
  const workflows = await Promise.all(files.map(async (name) => parseWorkflow(await git(repo, 'show', `HEAD:${name}`))));
  return missingGates(workflows, projectCommands(config));
}
