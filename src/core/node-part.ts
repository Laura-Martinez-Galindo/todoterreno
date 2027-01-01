import { z } from 'zod';
import { imageFor } from './isolation.ts';
import type { Part, Place } from './recipe.ts';

export const manifestSchema = z.object({
  scripts: z.record(z.string(), z.string()).default({}),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
});
export type Manifest = z.infer<typeof manifestSchema>;

const SCRIPTS = [['tipos', ['typecheck', 'type-check', 'types', 'tsc']], ['linter', ['lint']], ['pruebas', ['test:unit', 'test']], ['compilar', ['build']]] as const;
const MANAGERS = [['pnpm-lock.yaml', 'pnpm', 'pnpm install --frozen-lockfile'], ['yarn.lock', 'yarn', 'yarn install --immutable'], ['bun.lock', 'bun', 'bun install --frozen-lockfile'], ['package-lock.json', 'npm', 'npm ci']] as const;
const PORTS = [['next', 3000], ['nuxt', 3000], ['astro', 4321], ['@sveltejs/kit', 5173], ['vite', 5173], ['react-scripts', 3000]] as const;

type Runner = readonly [run: string, one: string];
const E2E = 'tests/acceptance/e2e';
/** Las pruebas de la aplicación completa corren con Playwright, aparte de las demás. */
const withE2e = ([run, one]: Runner): Runner => [`${run} && npx playwright test ${E2E} --pass-with-no-tests`, `${one} && npx playwright test ${E2E} -g "{name}" --pass-with-no-tests`];

/** `alone`: las de la aplicación completa van aparte, y este comando no debe intentar correrlas. */
function runnerOf(uses: (name: string) => boolean, typed: boolean, alone = false): Runner {
  const vitest = alone ? ` --exclude "${E2E}/**"` : '';
  const jest = alone ? ` --testPathIgnorePatterns "/node_modules/" "/${E2E}/"` : '';
  if (uses('vitest')) return [`npx vitest run {folder}${vitest} --passWithNoTests`, `npx vitest run {folder}${vitest} -t "{name}" --passWithNoTests`];
  if (uses('jest')) return [`npx jest {folder}${jest} --passWithNoTests`, `npx jest {folder}${jest} -t "{name}" --passWithNoTests`];
  const glob = `"{folder}/**/*.test.${typed ? 'ts' : 'js'}"`;
  return [`node --test ${glob}`, `node --test --test-name-pattern "{name}" ${glob}`];
}

const inFolder = (command: string, folder: string): string => command.replaceAll('{folder}', folder);

function acceptanceOf(uses: (name: string) => boolean, hasApp: boolean, runner: Runner): Part['acceptance'] {
  const e2e = hasApp && (uses('@playwright/test') || uses('playwright'));
  const [run, one] = e2e ? withE2e(runnerOf(uses, uses('typescript'), true)) : runner;
  return { run: inFolder(run, 'tests/acceptance'), one: inFolder(one, 'tests/acceptance'), paths: ['tests/acceptance/**'], separator: '-', e2e: e2e ? [`${E2E}/**`] : null };
}

const gatesOf = (scripts: Manifest['scripts'], manager: string): { name: string; run: string }[] =>
  SCRIPTS.flatMap(([name, options]) => {
    const script = options.find((option) => option in scripts && !scripts[option]?.includes('no test specified'));
    return script === undefined ? [] : [{ name, run: `${manager} run ${script}` }];
  });

function appOf(scripts: Manifest['scripts'], manager: string, uses: (name: string) => boolean): { start: string; url: string } | null {
  const port = PORTS.find(([name]) => uses(name))?.[1];
  return 'dev' in scripts && port !== undefined ? { start: `${manager} run dev`, url: `http://localhost:${port}/` } : null;
}

const platformOf = (uses: (name: string) => boolean): Part['platform'] => {
  if (uses('react-native') || uses('expo')) return 'celular';
  return uses('electron') || uses('@tauri-apps/api') ? 'escritorio' : null;
};
const PORT = 9333;
/** Electron se abre igual en todos los proyectos que no usan un empaquetador. Lo demás lo dice la persona. */
const nativeApp = (uses: (name: string) => boolean, scripts: Manifest['scripts'], manager: string): Part['app'] =>
  uses('electron') && !uses('electron-vite') ? { kind: 'escritorio', port: PORT, start: `${'build' in scripts ? `${manager} run build && ` : ''}npx electron . --remote-debugging-port=${PORT}` } : null;

/** Una carpeta con package.json. */
export function nodePart(manifest: Manifest, { files }: Pick<Place, 'files'>, playwright: string | null): Part {
  const { scripts } = manifest;
  const uses = (name: string): boolean => name in manifest.dependencies || name in manifest.devDependencies;
  const [, manager, setup] = MANAGERS.find(([lock]) => files.includes(lock)) ?? [null, 'npm', null];
  const gates = gatesOf(scripts, manager);
  if (gates.length === 0) throw new Error('El proyecto no tiene ningún control: ni tipos, ni linter, ni pruebas. Agrega al menos uno a `scripts` en package.json; sin eso nadie puede saber si un cambio sirve.');
  const runner = runnerOf(uses, uses('typescript'));
  const app = appOf(scripts, manager, uses);
  return {
    name: 'Node', setup, gates, app: nativeApp(uses, scripts, manager) ?? app, platform: platformOf(uses),
    acceptance: acceptanceOf(uses, app !== null && platformOf(uses) !== 'celular', runner),
    lessons: { run: inFolder(runner[0], 'tests/lessons'), paths: ['tests/lessons/**'] },
    rules: files.filter((name) => /^(eslint\.config\.\w+|\.eslintrc.*|\.dependency-cruiser\.\w+)$/.test(name)),
    makes: ['node_modules'], image: imageFor(playwright), cache: {}, screens: [], expected: ['tipos', 'linter', 'pruebas'],
  };
}
