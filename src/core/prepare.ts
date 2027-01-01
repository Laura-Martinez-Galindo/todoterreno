import type { Config } from './config.ts';
import { z } from 'zod';
import { anyAppSchema, type Platform } from './apps.ts';
import { configSchema } from './config.ts';
import { NO_BASE } from './foundation.ts';
import { isWindows } from './isolation.ts';
import { type Manifest, nodePart } from './node-part.ts';
import { joined, partsOf, type Placed, unwatched } from './parts.ts';
import type { Part } from './recipe.ts';

export interface Found {
  readonly files: readonly string[];
  /** Los archivos donde cada tecnología declara sus dependencias, con su texto. */
  readonly texts: Readonly<Record<string, string>>;
  /** Carpetas que crean las herramientas del proyecto y que Git no ignora. */
  readonly unignored: readonly string[];
  readonly windows: boolean;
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
  readonly commands?: z.infer<typeof commandsSchema> | undefined;
}

const { setup, gates, acceptance, lessons, contracts, profiles } = configSchema.shape;
/** Para una tecnología que el programa no conoce, o para corregir lo que dedujo. */
export const commandsSchema = z.strictObject({
  setup: setup.optional(), gates: gates.min(1).optional(), acceptance: acceptance.optional(), lessons: lessons.optional(),
  app: anyAppSchema.optional(), platform: configSchema.shape.platform.optional(), contracts: contracts.optional(), profiles: profiles.optional(),
});

export const CHARTER_FILE = 'ficha.md';
const SCREENS = ['**/components/**', '**/pages/**', '**/views/**', '**/ui/**', '**/*.css', '**/*.scss', '**/*.tsx', '**/*.jsx', '**/*.vue', '**/*.svelte', '**/*.astro'];
/** Lo que nadie construye a mano, aunque esté en la raíz. */
const NEVER = ['!**/.env*', '!.env*', '!node_modules/**'];

/** Lo que hay en un repositorio recién creado: textos y archivos de Git. */
const PAPER = /(^|\/)(LICEN[CS]E[^/]*|\.git[^/]*|[^/]+\.(md|txt|pdf|png|jpe?g|svg))$/i;
/** Lo que se conserva al completar la configuración de un proyecto nuevo. */
const KEPT = ['env', 'charter', 'resources', 'mcp', 'release', 'limits', 'agents'] as const;

const isolationOf = ({ docker, unisolated }: Found, { image, cache }: Part): { image: string; services: []; variables: Record<string, string> } | null => (docker && !unisolated && image !== null ? { image, services: [], variables: { ...cache } } : null);
const RISKY = ['**/auth/**', '**/*auth*', '**/*pago*', '**/*cobr*', '**/*factura*', '**/*checkout*', '**/*payment*', '**/*billing*', '**/migrations/**', '**/middleware.*'];
/** Las bases de datos y las rutas delicadas que ya se escribieron siguen ahí al completar la configuración. */
function withServices(fresh: ReturnType<typeof isolationOf>, previous: Found['previous']): Config['isolation'] {
  const before = previous?.isolation ?? null;
  if (isWindows(before)) return before;
  return fresh === null || before === null ? fresh : { ...fresh, services: before.services, variables: { ...fresh.variables, ...before.variables } };
}
/** Sin base todavía no se escoge: un null aquí se leería después como una decisión de la persona. */
const undecided = ({ unisolated }: Found): null | undefined => (unisolated ? null : undefined);
const riskyOf = (previous: Found['previous']): string[] => [...new Set([...(previous?.risk.high ?? []), ...RISKY])];
const keptFrom = (previous: Found['previous']): object => (previous === null ? {} : Object.fromEntries(KEPT.filter((name) => name in previous).map((name) => [name, previous[name]])));

/** Un repositorio donde todavía no hay nada que preparar. */
const isBlank = (files: readonly string[]): boolean => files.every((name) => name === '' || PAPER.test(name));
const NODE_BASE: Manifest = { scripts: { test: 'node --test' }, dependencies: {}, devDependencies: {} };
const UNKNOWN = 'No reconozco la tecnología de este proyecto. Busca en su documentación oficial cómo se instala y cómo corre sus pruebas, escribe esos comandos en `commands` dentro de un archivo .json y corre: factory preparar --archivo <archivo>. El formato está en docs/tecnologias.md de la fábrica';

/** Una tecnología que el programa no conoce, con los comandos que alguien buscó. */
function unknownPart({ gates: given, acceptance: accepts, lessons: learned }: NonNullable<Told['commands']> = {}, problem: string): Part {
  if (given === undefined || accepts === undefined || learned === undefined) throw new Error(problem);
  return { name: 'otra', setup: null, gates: given, acceptance: accepts, lessons: learned, rules: [], makes: [], image: null, cache: {}, screens: [], expected: [] };
}

/** Lo que se encontró en el proyecto, o null si solo se pueden usar los comandos que dio la persona. */
function wholeOf(found: Found, { commands }: Told): { readonly whole: Part; readonly parts: Placed[]; readonly problems: string[] } {
  const { parts, problems } = partsOf(found);
  if (parts.length > 0) return { whole: joined(parts), parts, problems };
  // Un proyecto vacío se completa después; mientras tanto, estos comandos no corren.
  if (problems.length === 0 && isBlank(found.files)) return { whole: { ...nodePart(NODE_BASE, found, null), gates: [] }, parts, problems: [] };
  return { whole: unknownPart(commands, problems[0] ?? UNKNOWN), parts, problems: [] };
}

/** Sin una aplicación web, una carpeta con pantallas también puede tener lógica: las dos partes la tocan. */
const profilesOf = (screens: readonly string[], platform: Platform | null): Config['profiles'] => ({
  backend: { paths: ['**', ...(platform === 'celular' ? [] : screens.map((pattern) => `!${pattern}`)), ...NEVER], skills: BUILDING[platform ?? 'web'].backend },
  ...(screens.length === 0 ? {} : { frontend: { paths: [...screens, ...NEVER], skills: BUILDING[platform ?? 'web'].frontend } }),
});
/** Qué aprende el constructor. Con las dos partes y `construir`, nunca más de tres. */
const BUILDING: Readonly<Record<Platform | 'web', { readonly backend: string[]; readonly frontend: string[] }>> = {
  web: { backend: ['factory:backend'], frontend: ['factory:frontend'] },
  celular: { backend: ['factory:backend'], frontend: ['factory:movil'] },
  escritorio: { backend: ['factory:escritorio'], frontend: ['factory:frontend'] },
  consola: { backend: ['factory:backend', 'factory:consola'], frontend: [] },
};
type GivenApp = z.input<typeof anyAppSchema>;
const platformOf = (app: GivenApp | null, { platform }: Part): Platform | null => {
  if (app === null || !('kind' in app)) return platform ?? null;
  return app.kind === 'android' ? 'celular' : app.kind;
};
/** Lo que se dibuja con páginas tiene las pantallas donde siempre. */
const screensOf = (app: GivenApp | null, platform: Platform | null, { name, screens }: Part): readonly string[] =>
  platform === 'consola' || (app === null && platform === null) || (platform === 'celular' && name !== 'Node') ? screens : [...new Set([...SCREENS, ...screens])];

/** Lo que dijo la persona gana sobre lo que dedujo el programa. */
function settled(whole: Part, commands: NonNullable<Told['commands']>): { app: GivenApp | null; gates: Part['gates']; platform: Platform | null } {
  const app = commands.app ?? whole.app ?? null;
  return { app, gates: commands.gates ?? whole.gates, platform: commands.platform ?? platformOf(app, whole) };
}

/** Configuración a partir de lo que el proyecto ya tiene, y lo que la persona debe completar. */
export function prepareConfig(found: Found, told: Told): { readonly config: object; readonly gaps: string[] } {
  const { githubBranch, previous } = found;
  const { whole, parts, problems } = wholeOf(found, told);
  const { commands = {} } = told;
  const { app, gates, platform } = settled(whole, commands);
  const screens = screensOf(app, platform, whole);
  const built = gates.length > 0;
  const isolation = built ? withServices(isolationOf(found, whole), previous) : undecided(found);
  const config = {
    claude: 'claude', charter: CHARTER_FILE, setup: isolation == null ? whole.setup : (whole.download ?? whole.setup), gates,
    style: screens.length === 0 ? null : 'DESIGN.md',
    acceptance: whole.acceptance, lessons: whole.lessons,
    contracts: ['**/contracts/**', ...whole.rules.filter((rule) => rule.includes('*') || found.files.includes(rule))],
    profiles: profilesOf(screens, platform),
    isolation,
    release: releaseOf(githubBranch, told),
    risk: { high: riskyOf(previous), medium: ['**'] },
    limits: { attempts: 3, openReviews: 3, instructionChars: 12_000, inputChars: 120_000, minutes: 20, usdPerSession: 10 },
    ...keptFrom(previous),
    ...commands,
    app, platform,
  };
  if (!built) return { config, gaps: [NO_BASE] };
  return { config, gaps: [...ignoreGap(found, whole), ...problems, ...unwatched(parts), ...partsGap(parts), ...lockGap(whole), ...appGap(app, platform, whole), ...isolationGaps(found, config.isolation ?? null), ...releaseGap(config.release)] };
}

const releaseOf = (branch: string | null, { pulls, url }: Told): { branch: string; production: object | null } | null =>
  pulls && branch !== null ? { branch, production: url === '' ? null : { run: null, url, version: null, rollback: null } } : null;

const isolationGap = (isolation: Config['isolation']): string =>
  isolation === null
    ? 'Los controles y la aplicación correrán con tus permisos: código escrito por agentes podría leer tus archivos. Instala Docker y completa `isolation`. En Windows también sirve sin Docker: `"isolation": { "windows": true }` y `factory aislar`'
    : isWindows(isolation)
      ? 'El código de los agentes correrá con otra cuenta de Windows, sin entrar a tu carpeta. Prepárala una vez: factory aislar'
      : `El código de los agentes correrá en un contenedor de Docker, sin ver tus archivos. Descarga su imagen una vez: docker pull ${isolation.image}`;

const ignoreGap = ({ unignored }: Found, { makes }: Part): string[] => {
  const loose = makes.filter((folder) => unignored.includes(folder));
  return loose.length === 0 ? [] : [`Agrega esto a .gitignore antes de seguir, o la fábrica creerá que el constructor lo escribió: ${loose.join(', ')}`];
};
const partsGap = (parts: readonly Placed[]): string[] => (parts.length < 2 ? [] : [`El proyecto tiene ${parts.length} partes: ${parts.map(({ name, folder }) => (folder === '' ? name : `${name} en ${folder}`)).join(', ')}. Los controles cubren todas, pero las pruebas de aceptación corren solo en ${(parts.find(({ app }) => app != null) ?? parts[0])?.name ?? ''}. Cámbialo en \`acceptance\` si lo importante está en otra`]);
const isolationGaps = ({ docker, unisolated }: Found, isolation: Config['isolation']): string[] => [isolationGap(isolation), ...(docker && !unisolated && isolation === null ? ['Tienes Docker, pero ninguna imagen oficial trae todo lo que este proyecto usa. Para aislarlo, arma una y ponla en `isolation.image`'] : [])];

const lockGap = ({ setup: install, name }: Part): string[] => (install === null && name === 'Node' ? ['No hay un archivo que fije las versiones, como package-lock.json. Cada instalación puede ser distinta'] : []);
function appGap(app: GivenApp | null, platform: Platform | null, { acceptance: { e2e } }: Part): string[] {
  if (app === null) return [`No sé cómo se abre la aplicación, así que QA solo leería el código. Completa \`app\`${platform === null ? ' si se puede abrir o llamar' : ''}: una página, un emulador de Android, una ventana o un programa de consola. Los ejemplos están en docs/tecnologias.md de la fábrica`];
  if (platform === 'celular') return ['QA usará la aplicación en un emulador de Android de este computador. En iPhone no se comprueba nada: eso necesita un Mac'];
  if (platform !== null) return [];
  return e2e == null ? ['El proyecto no tiene Playwright. Sin él, lo que se ve en pantalla solo lo comprueba QA, no una prueba que quede guardada. Instala `@playwright/test`, crea su `playwright.config` con `testDir` en la raíz y corre `preparar` otra vez'] : [];
}
function releaseGap(release: ReturnType<typeof releaseOf>): string[] {
  if (release === null) return ['Los cambios se quedan en este computador: no se abren pull requests'];
  return release.production === null ? [] : ['Supuse que el servicio publica solo al recibir la rama principal. Si no, completa `release.production.run`', 'Completa `release.production.version` y `rollback`: sin ellos no se comprueba qué versión quedó ni se puede volver atrás'];
}

/** Ficha corta: solo lo que el código no dice. */
export const charterText = ({ business, size, delicate, rules }: Told): string =>
  `${[['Negocio', business], ['Tamaño', size], ['Datos delicados', delicate], ['Reglas', rules]].filter(([, answer]) => answer !== '').map(([name = '', answer = '']) => `## ${name}\n${answer}`).join('\n\n')}\n`;
