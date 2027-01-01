import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { configSchema } from '../core/config.ts';
import { hasNoBase } from '../core/foundation.ts';
import { CHARTER_FILE, charterText, type Found, prepareConfig, type Told } from '../core/prepare.ts';
import type { Resource } from '../core/equipment.ts';
import { type Document, documentPath, documentText, KNOWLEDGE } from '../core/equip.ts';
import { git } from './git.ts';
import { execute } from './process.ts';
import { MANIFESTS, readStack } from './stack.ts';
import { readJson, writeJson } from './files.ts';

const CONFIG_FILE = 'factory.config.json';
const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

export async function inspectProject(repo: string): Promise<Found> {
  const previous = await readJson(join(repo, CONFIG_FILE), configSchema);
  if (previous !== null && !hasNoBase(previous)) throw new Error(`Este proyecto ya tiene ${CONFIG_FILE}. Cámbialo a mano para no perder lo que decidiste.`);
  const remote = await git(repo, 'remote', 'get-url', 'origin').catch(() => '');
  const files = (await git(repo, 'ls-files', '-z')).split('\0').filter((file) => file !== '');
  return {
    files, texts: await textsOf(repo, files), unignored: await unignoredIn(repo, files), windows: process.platform === 'win32',
    githubBranch: remote.includes('github.com') ? (await git(repo, 'branch', '--show-current')).trim() : null,
    docker: await execute('docker', ['--version'], { cwd: repo }).then(({ code }) => code === 0, () => false),
    playwright: (await readStack(repo).catch(() => [])).find((item) => item.startsWith('@playwright/test '))?.split(' ')[1] ?? null,
    previous,
    unisolated: (await readJson(join(repo, CONFIG_FILE), z.looseObject({ isolation: z.unknown().optional() })))?.isolation === null,
  };
}

const MAX_MANIFESTS = 60;
async function textsOf(repo: string, files: readonly string[]): Promise<Record<string, string>> {
  const manifests = files.filter((file) => MANIFESTS.test(file) || file.endsWith('package.json')).slice(0, MAX_MANIFESTS);
  return Object.fromEntries(await Promise.all(manifests.map(async (file) => [file, await readFile(join(repo, file), 'utf8').catch(() => '')] as const)));
}

/** Lo que dejan las herramientas de cada lenguaje. Si Git no lo ignora, parecería trabajo de un agente. */
const MADE = ['node_modules', '.venv', '__pycache__', '.pytest_cache', 'target', 'build', '.gradle', 'vendor', 'vendor/bundle', '.phpunit.cache', '.phpunit.result.cache', 'bin', 'obj', '.dart_tool'];
async function unignoredIn(repo: string, files: readonly string[]): Promise<string[]> {
  const folders = new Set(['', ...files.filter((file) => MANIFESTS.test(file)).map((file) => file.slice(0, file.lastIndexOf('/') + 1))]);
  const candidates = [...folders].flatMap((folder) => MADE.map((name) => `${folder}${name}`));
  const { stdout } = await execute('git', ['check-ignore', '--no-index', ...candidates.map((path) => `${path}/x`)], { cwd: repo });
  const ignored = new Set(stdout.split(/\r?\n/).map((path) => path.replace(/^"|"$|\/x"?$/g, '')));
  return candidates.filter((path) => !ignored.has(path));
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
