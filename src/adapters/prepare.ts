import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { configSchema } from '../core/config.ts';
import { CHARTER_FILE, charterText, type Found, manifestSchema, prepareConfig, type Told } from '../core/prepare.ts';
import type { Resource } from '../core/equipment.ts';
import { type Document, documentPath, documentText, KNOWLEDGE } from '../core/equip.ts';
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

/** Guarda lo que la persona aceptó. Tampoco lo guarda en Git. */
export async function saveKnowledge(repo: string, documents: readonly Document[], resources: readonly Resource[]): Promise<void> {
  const path = join(repo, CONFIG_FILE);
  const current = await readJson(path, z.record(z.string(), z.unknown()));
  await mkdir(join(repo, KNOWLEDGE), { recursive: true });
  for (const document of documents) await writeFile(join(repo, documentPath(document)), documentText(document, new Date().toISOString().slice(0, 10)));
  const config = { ...current, resources };
  configSchema.parse(config);
  await writeJson(path, config);
}
