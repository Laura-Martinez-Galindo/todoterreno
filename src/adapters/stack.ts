import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nodeStack, siteOf } from '../core/project.ts';
import { git } from './git.ts';

/** De otros lenguajes se muestra el comienzo del archivo donde declaran sus dependencias. */
export const MANIFESTS = /(^|\/)(requirements[\w-]*\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|pubspec\.yaml|[^/]+\.csproj)$/;
const MAX_FILES = 4;
const MAX_CHARS = 1500;

/** Tecnologías del proyecto, leídas del último commit. */
export async function readStack(repo: string): Promise<string[]> {
  const files = (await git(repo, 'ls-files', '-z')).split('\0');
  const show = (file: string): Promise<string> => git(repo, 'show', `HEAD:${file}`);
  const json = async (file: string): Promise<object | null> => {
    if (!files.includes(file)) return null;
    try {
      return JSON.parse(await show(file)) as object;
    } catch {
      return null;
    }
  };
  const [manifest, lock] = [await json('package.json'), await json('package-lock.json')];
  const others = files.filter((file) => MANIFESTS.test(file)).slice(0, MAX_FILES);
  return [
    ...(manifest === null ? [] : nodeStack(manifest, lock)),
    ...(await Promise.all(others.map(async (file) => `${file}:\n${(await show(file)).slice(0, MAX_CHARS)}`))),
  ];
}

const MAX_SITES = 40;

/** Cada librería dice en su package.json dónde está su documentación: es mejor punto de partida que un buscador. */
export async function readSites(repo: string, stack: readonly string[]): Promise<string[]> {
  const names = stack.map((item) => /^(@?[\w./-]+) \S+$/.exec(item)?.[1]).filter((name) => name !== undefined).slice(0, MAX_SITES);
  const sites = await Promise.all(names.map(async (name) => {
    const text = await readFile(join(repo, 'node_modules', name, 'package.json'), 'utf8').catch(() => null);
    return text === null ? null : siteOf(name, text);
  }));
  return sites.filter((site) => site !== null);
}
