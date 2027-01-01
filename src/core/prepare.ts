import type { Config } from './config.ts';
import { z } from 'zod';
import { NO_BASE } from './foundation.ts';
import { imageFor, isWindows } from './isolation.ts';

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
  /** Si este computador tiene Docker, el código de los agentes corre aislado. */
  readonly docker: boolean;
  /** Versión instalada de Playwright, o null. */
  readonly playwright: string | null;
  /** Lo que ya se decidió cuando el proyecto no tenía base, o null. */
  readonly previous: Config | null;
  /** La persona escribió `isolation: null`: ya aceptó que el código de los agentes corra con sus permisos. */
  readonly unisolated: boolean;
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

/** Lo que hay en un repositorio recién creado: textos y archivos de Git. */
const PAPER = /(^|\/)(LICEN[CS]E[^/]*|\.git[^/]*|[^/]+\.(md|txt|pdf|png|jpe?g|svg))$/i;
const EMPTY: Manifest = { scripts: {}, dependencies: {}, devDependencies: {} };
/** Lo que se conserva al completar la configuración de un proyecto nuevo. */
const KEPT = ['env', 'charter', 'resources', 'mcp', 'release', 'limits', 'agents'] as const;

const isolationOf = ({ docker, playwright, unisolated }: Found, hasBase: boolean): { image: string; services: []; variables: Record<string, string> } | null => (docker && hasBase && !unisolated ? { image: imageFor(playwright), services: [], variables: {} } : null);
const RISKY = ['**/auth/**', '**/*auth*', '**/*pago*', '**/*cobr*', '**/*factura*', '**/*checkout*', '**/*payment*', '**/*billing*', '**/migrations/**', '**/middleware.*'];
/** Las bases de datos y las rutas delicadas que ya se escribieron siguen ahí al completar la configuración. */
function withServices(fresh: ReturnType<typeof isolationOf>, previous: Found['previous']): Config['isolation'] {
  const before = previous?.isolation ?? null;
  if (isWindows(before)) return before;
  return fresh === null || before === null ? fresh : { ...fresh, services: before.services, variables: before.variables };
}
/** Sin base todavía no se escoge: un null aquí se leería después como una decisión de la persona. */
const undecided = ({ unisolated }: Found): null | undefined => (unisolated ? null : undefined);
const riskyOf = (previous: Found['previous']): string[] => [...new Set([...(previous?.risk.high ?? []), ...RISKY])];
const keptFrom = (previous: Found['previous']): object => (previous === null ? {} : Object.fromEntries(KEPT.filter((name) => name in previous).map((name) => [name, previous[name]])));

function manifestOf({ manifest, files }: Found): Manifest {
  if (manifest !== null) return manifest;
  if (files.every((name) => name === '' || PAPER.test(name))) return EMPTY;
  throw new Error('Todavía solo sé preparar proyectos con package.json. Para otro lenguaje, copia el factory.config.json de la fábrica y cambia los comandos.');
}

/** Configuración de un proyecto de Node a partir de lo que ya tiene, y lo que la persona debe completar. */
export function prepareConfig(found: Found, told: Told): { readonly config: object; readonly gaps: string[] } {
  const { files, githubBranch, previous } = found;
  const manifest = manifestOf(found);
  const { scripts } = manifest;
  const uses = (name: string): boolean => name in manifest.dependencies || name in manifest.devDependencies;
  const [, manager, setup] = MANAGERS.find(([lock]) => files.includes(lock)) ?? [null, 'npm', null];
  const gates = gatesOf(scripts, manager);
  const built = gates.length > 0;
  if (!built && manifest !== EMPTY) throw new Error('El proyecto no tiene ningún control: ni tipos, ni linter, ni pruebas. Agrega al menos uno a `scripts` en package.json; sin eso nadie puede saber si un cambio sirve.');
  const runner = runnerOf(uses, uses('typescript'));
  const app = appOf(scripts, manager, uses);
  const isolation = withServices(isolationOf(found, built), previous);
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
    isolation,
    release: releaseOf(githubBranch, told),
    risk: { high: riskyOf(previous), medium: ['**'] },
    limits: { attempts: 3, openReviews: 3, instructionChars: 12_000, inputChars: 120_000, minutes: 20, usdPerSession: 10 },
    ...keptFrom(previous),
  };
  if (built) return { config, gaps: gapsOf(gates.map(({ name }) => name), config) };
  return { config: { ...config, isolation: undecided(found) }, gaps: [NO_BASE] };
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

const isolationGap = (isolation: Config['isolation']): string =>
  isolation === null
    ? 'Los controles y la aplicación correrán con tus permisos: código escrito por agentes podría leer tus archivos. Instala Docker y completa `isolation`. En Windows también sirve sin Docker: `"isolation": { "windows": true }` y `factory aislar`'
    : isWindows(isolation)
      ? 'El código de los agentes correrá con otra cuenta de Windows, sin entrar a tu carpeta. Prepárala una vez: factory aislar'
      : `El código de los agentes correrá en un contenedor de Docker, sin ver tus archivos. Descarga su imagen una vez: docker pull ${isolation.image}`;

const gapsOf = (names: readonly string[], { setup, app, release, acceptance, isolation }: { isolation: Config['isolation']; setup: string | null; acceptance: { e2e: string[] | null }; app: object | null; release: { production: object | null } | null }): string[] => [
  ...SCRIPTS.slice(0, 3).filter(([name]) => !names.includes(name)).map(([name]) => `No encontré el control «${name}». Sin él, ese tipo de error pasa sin que nadie lo note`),
  ...(setup === null ? ['No hay un archivo que fije las versiones, como package-lock.json. Cada instalación puede ser distinta'] : []),
  ...(app !== null && acceptance.e2e === null ? ['El proyecto no tiene Playwright. Sin él, lo que se ve en pantalla solo lo comprueba QA, no una prueba que quede guardada. Instala `@playwright/test`, crea su `playwright.config` con `testDir` en la raíz y corre `preparar` otra vez'] : []),
  ...(app === null ? ['No sé cómo se abre la aplicación. Si tiene pantallas, completa `app` para que QA la use'] : []),
  isolationGap(isolation),
  ...(release === null ? ['Los cambios se quedan en este computador: no se abren pull requests'] : release.production === null ? [] : ['Supuse que el servicio publica solo al recibir la rama principal. Si no, completa `release.production.run`', 'Completa `release.production.version` y `rollback`: sin ellos no se comprueba qué versión quedó ni se puede volver atrás']),
];

/** Ficha corta: solo lo que el código no dice. */
export const charterText = ({ business, size, delicate, rules }: Told): string =>
  `${[['Negocio', business], ['Tamaño', size], ['Datos delicados', delicate], ['Reglas', rules]].filter(([, answer]) => answer !== '').map(([name = '', answer = '']) => `## ${name}\n${answer}`).join('\n\n')}\n`;
