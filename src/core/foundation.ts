import { isOldArchitecture } from './architecture.ts';
import type { Decision, Question } from './artifacts.ts';
import type { Config } from './config.ts';
import { qualityText } from './qualities.ts';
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
    context: `Proyecto nuevo, sin código. Lo primero que se va a construir: ${title}. Debe servir para el negocio y el tamaño de la ficha, tener tipos, linter, pruebas y cómo probar la aplicación completa (Playwright si son páginas), y nacer con su instalador oficial. Di el comando exacto para crearlo y en qué versión.`,
    why: 'De esto salen la base del proyecto, sus controles y lo que cuesta mantenerlo.',
    suggestion: null,
  },
];

const isTechnical = ({ kind }: Question): boolean => kind === 'architecture' || kind === 'technical';

/** Decisiones de otras especificaciones que siguen valiendo para todo el proyecto. Una del negocio solo si la persona dijo que es una regla. */
export const standing = ({ decisions, architecture }: Pick<State, 'decisions' | 'architecture'>, spec: string | null): Decision[] =>
  decisions.map(({ decision }) => decision).filter((decision) => !isOldArchitecture(decision, { architecture })).filter(({ spec: owner, choice, rule, question }) => owner !== spec && choice !== null && (isTechnical(question) || rule != null));

export const ruleText = ({ question, choice }: Pick<Decision, 'question' | 'choice'>): string => `${question.question} ${choice ?? ''}`;
export const standingText = (decision: Decision): string => `${decision.id}: ${decision.rule ?? ruleText(decision)}${decision.qualities === undefined ? '' : `. Debe cumplir: ${decision.qualities.map(qualityText).join('; ')}`}`;

/** Una respuesta del negocio que serviría en otros pedidos y todavía no se sabe si es una regla. */
export const couldBeRule = ({ question, choice, rule }: Decision): boolean => question.everywhere === true && !isTechnical(question) && choice !== null && rule === undefined;
