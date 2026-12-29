import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { configSchema } from '../core/config.ts';
import { CHARTER_FILE, charterText, type Found, manifestSchema, prepareConfig, type Told } from '../core/prepare.ts';
import { git } from './git.ts';
import { readJson, writeJson } from './store.ts';

const CONFIG_FILE = 'factory.config.json';
const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

export async function inspectProject(repo: string): Promise<Found> {
  if (await exists(join(repo, CONFIG_FILE))) throw new Error(`Este proyecto ya tiene ${CONFIG_FILE}. Cámbialo a mano para no perder lo que decidiste.`);
  const remote = await git(repo, 'remote', 'get-url', 'origin').catch(() => '');
  return {
    manifest: await readJson(join(repo, 'package.json'), manifestSchema),
    files: (await git(repo, 'ls-files', '-z')).split('\0'),
    githubBranch: remote.includes('github.com') ? (await git(repo, 'branch', '--show-current')).trim() : null,
  };
}

/** Escribe la configuración y la ficha. No las guarda en Git: la persona las lee primero. */
export async function saveProject(repo: string, found: Found, told: Told): Promise<string[]> {
  const { config, gaps } = prepareConfig(found, told);
  configSchema.parse(config);
  await writeJson(join(repo, CONFIG_FILE), config);
  if (!(await exists(join(repo, CHARTER_FILE)))) await writeFile(join(repo, CHARTER_FILE), charterText(told));
  return gaps;
}
