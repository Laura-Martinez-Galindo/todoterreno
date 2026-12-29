import { nodeStack } from '../core/project.ts';
import { git } from './git.ts';

/** De otros lenguajes se muestra el comienzo del archivo donde declaran sus dependencias. */
const MANIFESTS = /(^|\/)(requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|pubspec\.yaml|[^/]+\.csproj)$/;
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
