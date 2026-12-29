import type { Risk, Ticket } from './artifacts.ts';
import type { Config } from './config.ts';
import { CONTROL_FILES } from './controls.ts';
import { KNOWLEDGE } from './equip.ts';
import { PIPELINE_PATHS } from './release.ts';

const ORDER: readonly Risk[] = ['low', 'medium', 'high'];
/** Ningún agente toca esto, aunque la configuración del proyecto lo permita. */
const PROTECTED = ['factory/**', '.factory/**', 'factory.config.json', '.github/**', '.git/**', '.claude/**', `${KNOWLEDGE}/**`];

/** `.github` solo se abre para el paso que prepara la publicación, que recibe exactamente esas carpetas. */
const protectedFrom = (allowed: readonly string[]): string[] => [
  ...(allowed.length === PIPELINE_PATHS.length && PIPELINE_PATHS.every((pattern) => allowed.includes(pattern)) ? PROTECTED.filter((pattern) => pattern !== '.github/**') : PROTECTED),
  // Un archivo de control solo se abre si alguien lo nombró: el ticket que aprobó la persona o los contratos del arquitecto.
  ...CONTROL_FILES.filter((control) => !allowed.some((entry) => entry === control || (!entry.startsWith('!') && !entry.includes('**') && glob(control).test(entry)))),
];

export const controlFiles = (files: readonly string[]): string[] => files.filter((file) => matches(file, CONTROL_FILES));

const escape = (text: string) => text.replace(/[.+^${}()|[\]\\?]/g, '\\$&');

/** Un patrón que empieza con `!` excluye y siempre gana, sin importar el orden. */
export function matches(path: string, patterns: readonly string[]): boolean {
  if (path.split('/').includes('..')) return false;
  const excluded = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1));
  const included = patterns.filter((pattern) => !pattern.startsWith('!'));
  return included.some((pattern) => glob(pattern).test(path)) && !excluded.some((pattern) => glob(pattern).test(path));
}

/** `**` + `/` también vale por ninguna carpeta: `**` + `/auth/**` incluye `auth/` en la raíz, como en Git. */
function glob(pattern: string): RegExp {
  const body = pattern
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => (part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : escape(part)))
    .join('');
  return new RegExp(`^${body}$`, 'i');
}

export const filesOutside = (changed: readonly string[], allowed: readonly string[]): string[] =>
  changed.filter((path) => !matches(path, allowed) || matches(path, protectedFrom(allowed)));

/**
 * Las reglas de escritura que recibe Claude Code, para que impida lo que después igual se comprueba.
 * Cada entrada de `folders` puede traer una parte completa: lo que una excluye solo se prohíbe si ninguna otra lo permite.
 */
export function editRules(folders: readonly string[]): { readonly allow: string[]; readonly deny: string[] } {
  const parts = folders.map((entry) => entry.split(', '));
  const rule = (pattern: string): string => `Edit(${pattern})`;
  const allowed = parts.flat().filter((pattern) => !pattern.startsWith('!'));
  const areas = parts.filter((part) => part.some((pattern) => !pattern.startsWith('!')));
  const loose = parts.filter((part) => !areas.includes(part)).flat();
  const excluded = [...new Set(parts.flat().filter((pattern) => pattern.startsWith('!')))].filter((pattern) => loose.includes(pattern) || areas.every((part) => part.includes(pattern)));
  return { allow: allowed.map(rule), deny: [...excluded.map((pattern) => pattern.slice(1)), ...protectedFrom(allowed)].map(rule) };
}

/** El constructor nunca edita contratos, pruebas de aceptación ni reglas aprendidas. `named` son los archivos que nombra su ticket. */
export const builderPaths = (config: Config, profile: string, named: readonly string[] = []): string[] => [
  ...(config.profiles[profile]?.paths ?? []),
  ...controlFiles(named).filter((file) => matches(file, config.profiles[profile]?.paths ?? [])),
  ...[config.charter, config.style].flatMap((file) => (file === null ? [] : [`!${file}`])),
  ...[...config.contracts, ...config.acceptance.paths, ...config.lessons.paths]
    .filter((pattern) => !pattern.startsWith('!'))
    .map((pattern) => `!${pattern}`),
];

export function highestRisk(...risks: readonly Risk[]): Risk {
  return ORDER[Math.max(...risks.map((risk) => ORDER.indexOf(risk)))] ?? 'high';
}

/** El código fija el mínimo: un agente puede subir el riesgo, nunca bajarlo. */
export function minimumRisk(files: readonly string[], rules: Config['risk']): Risk {
  if (files.some((path) => matches(path, rules.high))) return 'high';
  if (files.some((path) => matches(path, rules.medium))) return 'medium';
  return 'low';
}

export const realRisk = (item: Pick<Ticket, 'files' | 'risk'>, rules: Config['risk']): Risk =>
  highestRisk(item.risk, minimumRisk(item.files, rules));

/** QA revisa todo cambio. El equipo rojo entra si el riesgo es alto o el programa vio una línea delicada. */
export const needsRedTeam = (risk: Risk, sensitive: readonly string[]): boolean => risk === 'high' || sensitive.length > 0;
