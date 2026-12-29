import { access, cp, mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import type { Config } from '../core/config.ts';
import type { Lab } from '../workflow/ports.ts';
import { shellCommands } from './commands.ts';
import { cleanEnv } from './process.ts';

const ENGINE_MODULES = join(import.meta.dirname, '..', '..', 'node_modules');

const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
/** Nombres de una carpeta, en orden. Vacío si no existe. */
export const names = async (folder: string): Promise<string[]> => ((await exists(folder)) ? (await readdir(folder)).sort() : []);

const listed = async (root: string): Promise<string[]> =>
  (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));

/** Trabaja en una copia de `cwd` con los archivos de `overlay` encima. */
async function inCopy<T>(cwd: string, overlay: string | null, work: (copy: string) => Promise<T>): Promise<T> {
  const copy = await mkdtemp(join(tmpdir(), 'factory-version-'));
  try {
    await cp(cwd, copy, { recursive: true });
    if (overlay !== null) await cp(overlay, copy, { recursive: true });
    // Las pruebas de pantalla usan el Playwright de la fábrica: así un caso no instala nada.
    await symlink(ENGINE_MODULES, join(copy, 'node_modules'), 'junction');
    return await work(copy);
  } finally {
    await rm(copy, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Comprueba lo que hizo un agente corriendo comandos en copias de su carpeta. */
export function trials(cases: string, config: Config): Pick<Lab, 'tryVersions' | 'files' | 'contains' | 'changed' | 'tryHidden'> {
  const commands = shellCommands(config.limits.minutes, cleanEnv(config.env));
  return {
    tryVersions: async (name, cwd, command) => {
      const folder = join(cases, name, 'versiones');
      const versions = ['antes', ...(await names(folder))];
      // Cada prueba de pantalla abre la aplicación y un navegador: muchos a la vez fallan por lentos, no por la versión.
      const together = (await exists(join(cwd, 'playwright.config.js'))) ? 2 : versions.length;
      const results: Record<string, 'pasa' | 'falla'> = {};
      for (let start = 0; start < versions.length; start += together) {
        await Promise.all(versions.slice(start, start + together).map(async (version) => {
          results[version] = await inCopy(cwd, version === 'antes' ? null : join(folder, version), async (copy) => ((await commands.run(command, copy)).ok ? 'pasa' : 'falla'));
        }));
      }
      return results;
    },
    files: (name) => listed(join(cases, name, 'proyecto')),
    contains: async (name, files, text) => (await Promise.all(files.map((file) => readFile(join(cases, name, 'proyecto', file), 'utf8').catch(() => '')))).some((content) => content.includes(text)),
    async changed(name, cwd) {
      const original = join(cases, name, 'proyecto');
      const read = (path: string): Promise<string | null> => readFile(path, 'utf8').catch(() => null);
      const files = [...new Set([...(await listed(original)), ...(await listed(cwd))])].sort();
      const same = await Promise.all(files.map(async (file) => (await read(join(original, file))) === (await read(join(cwd, file)))));
      return files.filter((_, index) => same[index] === false);
    },
    async tryHidden(name, cwd, runs) {
      const hidden = join(cases, name, 'oculto');
      const results: Record<string, 'pasa' | 'falla'> = {};
      // Una por una: cada una abre la aplicación y un navegador.
      for (const [id, run] of Object.entries(runs)) {
        results[id] = await inCopy(cwd, null, async (copy) => {
          if (await exists(hidden)) await cp(hidden, join(copy, 'tests', 'oculto'), { recursive: true });
          return (await commands.run(run, copy)).ok ? 'pasa' : 'falla';
        });
      }
      return results;
    },
  };
}
