import { z } from 'zod';

export const manifestSchema = z.object({
  scripts: z.record(z.string(), z.string()).default({}),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
});
type Manifest = z.infer<typeof manifestSchema>;

export interface Found {
  /** package.json, o null si el proyecto no es de Node. */
  readonly manifest: Manifest | null;
  readonly files: readonly string[];
  /** Rama principal, si el repositorio está en GitHub. */
  readonly githubBranch: string | null;
}
/** Lo que solo sabe la persona. Vacío: no lo dijo. */
export interface Told {
  readonly business: string;
  readonly size: string;
  readonly delicate: string;
  readonly rules: string;
  readonly pulls: boolean;
  /** Dirección donde la ven los usuarios. */
  readonly url: string;
}

export const CHARTER_FILE = 'ficha.md';
const SCRIPTS = [['tipos', ['typecheck', 'type-check', 'types', 'tsc']], ['linter', ['lint']], ['pruebas', ['test:unit', 'test']], ['compilar', ['build']]] as const;
const MANAGERS = [['pnpm-lock.yaml', 'pnpm', 'pnpm install --frozen-lockfile'], ['yarn.lock', 'yarn', 'yarn install --immutable'], ['bun.lock', 'bun', 'bun install --frozen-lockfile'], ['package-lock.json', 'npm', 'npm ci']] as const;
const PORTS = [['next', 3000], ['nuxt', 3000], ['astro', 4321], ['@sveltejs/kit', 5173], ['vite', 5173], ['react-scripts', 3000]] as const;
const SCREENS = ['**/components/**', '**/pages/**', '**/views/**', '**/ui/**', '**/*.css', '**/*.scss', '**/*.tsx', '**/*.jsx', '**/*.vue', '**/*.svelte', '**/*.astro'];
/** Lo que nadie construye a mano, aunque esté en la raíz. */
const NEVER = ['!**/.env*', '!.env*', '!node_modules/**'];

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

function acceptanceOf(uses: (name: string) => boolean, hasApp: boolean, runner: Runner): { run: string; one: string; paths: string[]; e2e: string[] | null } {
  const e2e = hasApp && (uses('@playwright/test') || uses('playwright'));
  const [run, one] = e2e ? withE2e(runnerOf(uses, uses('typescript'), true)) : runner;
  return { run: inFolder(run, 'tests/acceptance'), one: inFolder(one, 'tests/acceptance'), paths: ['tests/acceptance/**'], e2e: e2e ? [`${E2E}/**`] : null };
}

/** Configuración de un proyecto de Node a partir de lo que ya tiene, y lo que la persona debe completar. */
export function prepareConfig({ manifest, files, githubBranch }: Found, told: Told): { readonly config: object; readonly gaps: string[] } {
  if (manifest === null) throw new Error('Todavía solo sé preparar proyectos con package.json. Para otro lenguaje, copia el factory.config.json de la fábrica y cambia los comandos.');
  const { scripts } = manifest;
  const uses = (name: string): boolean => name in manifest.dependencies || name in manifest.devDependencies;
  const [, manager, setup] = MANAGERS.find(([lock]) => files.includes(lock)) ?? [null, 'npm', null];
  const gates = gatesOf(scripts, manager);
  if (gates.length === 0) throw new Error('El proyecto no tiene ningún control: ni tipos, ni linter, ni pruebas. Agrega al menos uno a `scripts` en package.json; sin eso nadie puede saber si un cambio sirve.');
  const runner = runnerOf(uses, uses('typescript'));
  const app = appOf(scripts, manager, uses);
  const config = {
    claude: 'claude', charter: CHARTER_FILE, setup, gates,
    style: app === null ? null : 'DESIGN.md',
    acceptance: acceptanceOf(uses, app !== null, runner),
    lessons: { run: inFolder(runner[0], 'tests/lessons'), paths: ['tests/lessons/**'] },
    contracts: ['**/contracts/**', ...files.filter((name) => /^(eslint\.config\.\w+|\.eslintrc.*|\.dependency-cruiser\.\w+)$/.test(name))],
    profiles: {
      backend: { paths: ['**', ...(app === null ? [] : SCREENS.map((pattern) => `!${pattern}`)), ...NEVER], skills: ['factory:backend'] },
      ...(app === null ? {} : { frontend: { paths: [...SCREENS, ...NEVER], skills: ['factory:frontend'] } }),
    },
    app,
    release: releaseOf(githubBranch, told),
    risk: { high: ['**/auth/**', '**/*auth*', '**/*pago*', '**/*cobr*', '**/*factura*', '**/*checkout*', '**/*payment*', '**/*billing*', '**/migrations/**', '**/middleware.*'], medium: ['**'] },
    limits: { attempts: 3, openReviews: 3, instructionChars: 12_000, inputChars: 120_000, minutes: 20, usdPerSession: 10 },
    agents: Object.fromEntries((['researcher', 'planner', 'architect', 'testAuthor', 'builder', 'qa'] as const).map((role) => [role, { model: role === 'builder' ? 'sonnet' : 'opus', maxUsd: 3 }])),
  };
  return { config, gaps: gapsOf(gates.map(({ name }) => name), config) };
}

const gatesOf = (scripts: Manifest['scripts'], manager: string): { name: string; run: string }[] =>
  SCRIPTS.flatMap(([name, options]) => {
    const script = options.find((option) => option in scripts && !scripts[option]?.includes('no test specified'));
    return script === undefined ? [] : [{ name, run: `${manager} run ${script}` }];
  });

const releaseOf = (branch: string | null, { pulls, url }: Told): { branch: string; production: object | null } | null =>
  pulls && branch !== null ? { branch, production: url === '' ? null : { run: null, url, version: null, rollback: null } } : null;

function appOf(scripts: Manifest['scripts'], manager: string, uses: (name: string) => boolean): { start: string; url: string } | null {
  const port = PORTS.find(([name]) => uses(name))?.[1];
  return 'dev' in scripts && port !== undefined ? { start: `${manager} run dev`, url: `http://localhost:${port}/` } : null;
}

const gapsOf = (names: readonly string[], { setup, app, release, acceptance }: { setup: string | null; acceptance: { e2e: string[] | null }; app: object | null; release: { production: object | null } | null }): string[] => [
  ...SCRIPTS.slice(0, 3).filter(([name]) => !names.includes(name)).map(([name]) => `No encontré el control «${name}». Sin él, ese tipo de error pasa sin que nadie lo note`),
  ...(setup === null ? ['No hay un archivo que fije las versiones, como package-lock.json. Cada instalación puede ser distinta'] : []),
  ...(app !== null && acceptance.e2e === null ? ['El proyecto no tiene Playwright. Sin él, lo que se ve en pantalla solo lo comprueba QA, no una prueba que quede guardada. Instala `@playwright/test`, crea su `playwright.config` con `testDir` en la raíz y corre `preparar` otra vez'] : []),
  ...(app === null ? ['No sé cómo se abre la aplicación. Si tiene pantallas, completa `app` para que QA la use'] : []),
  ...(release === null ? ['Los cambios se quedan en este computador: no se abren pull requests'] : release.production === null ? [] : ['Supuse que el servicio publica solo al recibir la rama principal. Si no, completa `release.production.run`', 'Completa `release.production.version` y `rollback`: sin ellos no se comprueba qué versión quedó ni se puede volver atrás']),
];

/** Ficha corta: solo lo que el código no dice. */
export const charterText = ({ business, size, delicate, rules }: Told): string =>
  `${[['Negocio', business], ['Tamaño', size], ['Datos delicados', delicate], ['Reglas', rules]].filter(([, answer]) => answer !== '').map(([name = '', answer = '']) => `## ${name}\n${answer}`).join('\n\n')}\n`;
