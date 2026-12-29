import type { Decision, Question } from './artifacts.ts';
import type { Config } from './config.ts';
import type { State } from './state.ts';

/** Un proyecto nuevo todavía no tiene controles: ahí se puede decidir, pero no construir. */
export const hasNoBase = ({ gates }: Pick<Config, 'gates'>): boolean => gates.length === 0;

export const NO_BASE =
  'Este proyecto todavía no tiene base, así que puedes planear y decidir, pero no construir. Cuando escojas repositorios y tecnologías: crea el proyecto con su instalador oficial, comprueba que tenga tipos, linter y pruebas, guárdalo en Git y corre otra vez: factory preparar';

/** Lo primero que decide un proyecto nuevo. Lo pregunta el programa para que ningún agente lo dé por hecho. */
export const firstQuestions = (title: string): Omit<Question, 'id'>[] => [
  {
    kind: 'architecture',
    question: '¿Cuántos repositorios usamos y qué va en cada uno?',
    context: `Proyecto nuevo, sin código. Lo primero que se va a construir: ${title}. La fábrica trabaja en un repositorio a la vez. En uno solo puede separar pantallas y servidor en carpetas, con un constructor para cada parte, y probarlas juntas antes de unir. Con dos, una función que toca ambos son dos pedidos y ninguna prueba cubre la unión antes de publicar.`,
    why: 'Decide dónde se instala la fábrica y si cada cambio se puede probar completo.',
    suggestion: null,
  },
  {
    kind: 'technical',
    question: '¿Con qué tecnologías se construye?',
    context: `Proyecto nuevo, sin código. Lo primero que se va a construir: ${title}. Debe servir para el negocio y el tamaño de la ficha, tener tipos, linter, pruebas y Playwright, y nacer con su instalador oficial. Di el comando exacto para crearlo y en qué versión.`,
    why: 'De esto salen la base del proyecto, sus controles y lo que cuesta mantenerlo.',
    suggestion: null,
  },
];

/** Decisiones de otras especificaciones que siguen valiendo para todo el proyecto. */
export const standing = ({ decisions }: Pick<State, 'decisions'>, spec: string | null): Decision[] =>
  decisions.map(({ decision }) => decision).filter(({ spec: owner, choice, question: { kind } }) => owner !== spec && choice !== null && (kind === 'architecture' || kind === 'technical'));

export const standingText = ({ id, question, choice }: Decision): string => `${id}: ${question.question} ${choice ?? ''}`;
