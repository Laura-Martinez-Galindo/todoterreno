import type { Risk, Ticket } from './artifacts.ts';
import type { Config } from './config.ts';

const ORDER: readonly Risk[] = ['low', 'medium', 'high'];
/** Ningún agente toca esto, aunque la configuración del proyecto lo permita. */
const PROTECTED = ['factory/**', '.factory/**', 'factory.config.json', '.github/**', '.git/**', '.claude/**'];

const escape = (text: string) => text.replace(/[.+^${}()|[\]\\?]/g, '\\$&');

/** Un patrón que empieza con `!` excluye y siempre gana, sin importar el orden. */
export function matches(path: string, patterns: readonly string[]): boolean {
  if (path.split('/').includes('..')) return false;
  const excluded = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1));
  const included = patterns.filter((pattern) => !pattern.startsWith('!'));
  return included.some((pattern) => glob(pattern).test(path)) && !excluded.some((pattern) => glob(pattern).test(path));
}

function glob(pattern: string): RegExp {
  const body = pattern
    .split('**')
    .map((part) => part.split('*').map(escape).join('[^/]*'))
    .join('.*');
  return new RegExp(`^${body}$`, 'i');
}

export const filesOutside = (changed: readonly string[], allowed: readonly string[]): string[] =>
  changed.filter((path) => !matches(path, allowed) || matches(path, PROTECTED));

/** El constructor nunca edita contratos, pruebas de aceptación ni reglas aprendidas. */
export const builderPaths = (config: Config, profile: string): string[] => [
  ...(config.profiles[profile]?.paths ?? []),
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

/** QA revisa todo cambio. El riesgo alto, o una línea delicada, suma otra sesión, sin memoria de la primera, que intenta romperlo. */
export const reviewModes = (risk: Risk, sensitive: readonly string[]): readonly ('review' | 'attack')[] => (risk === 'high' || sensitive.length > 0 ? ['review', 'attack'] : ['review']);
