import { manifestSchema, nodePart } from './node-part.ts';
import type { Part, Place } from './recipe.ts';
import { RECIPES } from './recipes.ts';

interface Project {
  readonly files: readonly string[];
  /** Los archivos donde cada tecnología declara sus dependencias, con su texto. */
  readonly texts: Readonly<Record<string, string>>;
  readonly playwright: string | null;
  readonly windows: boolean;
}
export type Placed = Part & { readonly folder: string };

/** Carpetas que traen su propio archivo de dependencias sin ser una parte del proyecto. */
const ASIDE = /(^|\/)(node_modules|vendor|tests?|specs?|examples?|docs?|android|ios|macos|linux|windows|\.[^/]+)\//i;
const MAX_DEPTH = 3;
const NODE = /^package\.json$/;
const KINDS = [NODE, ...RECIPES.map(([pattern]) => pattern)];
const parentOf = (file: string): string => file.slice(0, file.lastIndexOf('/') + 1);
const nameOf = (file: string): string => file.slice(file.lastIndexOf('/') + 1);

interface Spot { readonly folder: string; readonly kind: RegExp }
/** Una subcarpeta con la misma tecnología que la de arriba es un módulo suyo, no otra parte. */
function spotsOf(files: readonly string[]): Spot[] {
  const found = files.filter((file) => !ASIDE.test(file) && file.split('/').length <= MAX_DEPTH).flatMap((file): Spot[] => {
    const kind = KINDS.find((pattern) => pattern.test(nameOf(file)));
    return kind === undefined ? [] : [{ folder: parentOf(file), kind }];
  });
  const spots = [...new Map(found.map((spot) => [`${spot.folder}:${KINDS.indexOf(spot.kind)}`, spot])).values()].sort((a, b) => a.folder.length - b.folder.length || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return spots.filter(({ folder, kind }) => !spots.some((other) => other.kind === kind && other.folder !== folder && folder.startsWith(other.folder)));
}

function partOf({ folder, kind }: Spot, { files, texts, playwright, windows }: Project): Part {
  const place: Place = { folder, windows, files: files.filter((file) => file.startsWith(folder)).map((file) => file.slice(folder.length)), text: (file) => texts[`${folder}${file}`] ?? '' };
  const recipe = RECIPES.find(([pattern]) => pattern === kind)?.[1];
  if (recipe !== undefined) return recipe(place);
  return nodePart(manifestSchema.parse(JSON.parse(place.text('package.json'))), place, playwright);
}

/** Las partes del proyecto y por qué no se pudo usar alguna. */
export function partsOf(project: Project): { readonly parts: Placed[]; readonly problems: string[] } {
  const parts: Placed[] = [];
  const problems: string[] = [];
  for (const spot of spotsOf(project.files)) {
    try {
      parts.push({ ...partOf(spot, project), folder: spot.folder });
    } catch (error) {
      problems.push(`${spot.folder === '' ? '' : `En ${spot.folder}: `}${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { parts, problems };
}

const enter = (folder: string, command: string): string => (folder === '' ? command : `cd "${folder.slice(0, -1)}" && ${command}`);
const leave = (folder: string): string => (folder === '' ? '' : ` && cd "${folder.split('/').slice(1).map(() => '..').join('/')}"`);

function appFrom(folder: string, app: Part['app']): Part['app'] {
  if (app == null) return null;
  if (!('kind' in app)) return { ...app, start: enter(folder, app.start) };
  if (app.kind === 'android') return { ...app, build: enter(folder, app.build), apk: `${folder}${app.apk}` };
  return app.kind === 'escritorio' ? { ...app, start: enter(folder, app.start) } : app;
}

/** Un comando por carpeta, cada uno desde la suya. Con `||` adentro, los paréntesis evitan que se salte el siguiente. */
function inTurn(all: readonly { readonly run: string | null; readonly where: string }[]): string | null {
  const some = all.flatMap(({ run, where }) => (run === null ? [] : [{ run: run.includes('||') ? `(${run})` : run, where }]));
  return some.length === 0 ? null : some.map(({ run, where }, index) => `${enter(where, run)}${index < some.length - 1 ? leave(where) : ''}`).join(' && ');
}

/** Todas las partes como un solo proyecto. Las pruebas de aceptación corren en una: la que tiene la aplicación, o la primera. */
export function joined(parts: readonly Placed[]): Part {
  const [first] = parts;
  if (first === undefined) throw new Error('No hay ninguna parte');
  const main = parts.find(({ app }) => app != null) ?? first;
  const { folder } = main;
  const put = (paths: readonly string[], where = folder): string[] => paths.map((path) => `${where}${path}`);
  return {
    ...main,
    setup: inTurn(parts.map(({ setup, folder: where }) => ({ run: setup, where }))),
    download: inTurn(parts.map(({ setup, download, folder: where }) => ({ run: download ?? setup, where }))),
    gates: parts.flatMap((part) => part.gates.map(({ name, run }) => ({ name: parts.length > 1 ? `${name} de ${part.folder === '' ? part.name : part.folder.slice(0, -1)}` : name, run: enter(part.folder, run) }))),
    acceptance: { ...main.acceptance, run: enter(folder, main.acceptance.run), one: main.acceptance.one === null ? null : enter(folder, main.acceptance.one), paths: put(main.acceptance.paths), e2e: main.acceptance.e2e == null ? null : put(main.acceptance.e2e) },
    lessons: { run: enter(folder, main.lessons.run), paths: put(main.lessons.paths) },
    rules: parts.flatMap((part) => put(part.rules, part.folder)),
    makes: parts.flatMap((part) => put(part.makes, part.folder)),
    app: appFrom(folder, main.app),
    platform: main.platform,
    // Ninguna imagen trae dos lenguajes: esa la arma la persona.
    image: parts.every(({ image }) => image === first.image) ? first.image : null,
    cache: Object.assign({}, ...parts.map(({ cache }) => cache)) as Part['cache'],
    screens: parts.flatMap((part) => put(part.screens, part.folder)),
    expected: first.expected,
  };
}

/** Lo que nadie vigila en cada parte. */
export const unwatched = (parts: readonly Placed[]): string[] =>
  parts.flatMap(({ expected, gates, folder }) => expected.filter((name) => !gates.some((gate) => gate.name.includes(name))).map((name) => `No encontré el control «${name}»${folder === '' ? '' : ` en ${folder}`}. Sin él, ese tipo de error pasa sin que nadie lo note`));
