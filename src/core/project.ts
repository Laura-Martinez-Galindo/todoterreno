import type { StepName } from './handoffs.ts';

/** Secciones de la ficha del proyecto y qué paso lee cada una. Lo que no tenga una de estas secciones llega a planificador y arquitecto. */
const READERS: Readonly<Record<string, readonly StepName[]>> = {
  negocio: ['spec', 'diagnose', 'research', 'evidence', 'equip', 'design', 'style'],
  tamaño: ['spec', 'research', 'evidence', 'equip', 'design'],
  'datos delicados': ['spec', 'diagnose', 'design', 'audit'],
  publicación: ['design', 'pipeline'],
};
const REST: readonly StepName[] = ['spec', 'diagnose', 'design'];

/** Cada agente recibe solo su parte de la ficha. null si no hay nada para él. */
export function charterFor(charter: string | null, step: StepName): string | null {
  const parts = (charter ?? '').split(/^(?=## )/m).filter((part) => {
    const name = /^## (.+)/.exec(part)?.[1]?.trim().toLowerCase() ?? '';
    return (READERS[name] ?? REST).includes(step) && part.replace(/^#.*$/gm, '').trim() !== '';
  });
  return parts.length === 0 ? null : parts.join('').trim();
}

interface Manifest {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}
interface Lock {
  readonly packages?: Readonly<Record<string, { readonly version?: string }>>;
}

/** Una dependencia que vive en el propio proyecto no dice nada de sus tecnologías, y su nombre es privado. */
const isPublic = (range: string): boolean => !/^(file|link|workspace|portal|git)|:\/\/|^[\w-]+\/[\w-]+/.test(range);

/** Tecnologías de un proyecto de Node con la versión instalada, que puede ser otra que la escrita en package.json. */
export function nodeStack({ dependencies = {}, devDependencies = {} }: Manifest, lock: Lock | null): string[] {
  return Object.entries({ ...dependencies, ...devDependencies })
    .filter(([, range]) => isPublic(range))
    .map(([name, range]) => `${name} ${lock?.packages?.[`node_modules/${name}`]?.version ?? range}`);
}

/** Dónde suele venir la documentación de una librería ya instalada: es la de esa versión, no la que el modelo recuerda. */
export const docsOf = (stack: readonly string[]): string[] =>
  stack.map((item) => item.split(' ')[0] ?? '').flatMap((name) => [`node_modules/${name}/dist/docs`, `node_modules/${name}/llms.txt`]);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Página y código de una librería, según su package.json. null si no los dice. */
export function siteOf(name: string, manifest: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifest);
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;
  const { homepage, repository } = parsed;
  const source = isObject(repository) ? repository['url'] : repository;
  const links = [homepage, source].filter((link) => typeof link === 'string').map((link) => link.replace(/^git\+/, '').replace(/\.git$/, '')).filter((link) => link.startsWith('https://'));
  return links.length === 0 ? null : `${name}: ${[...new Set(links)].join(' y ')}`;
}
