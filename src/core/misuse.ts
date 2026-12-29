import { z } from 'zod';
import { text } from './fields.ts';

/**
 * Lo que alguien haría mal, a propósito o sin querer. Es una lista fija: el planificador responde cada punto
 * y no puede olvidar uno. Los más repetidos en código hecho por agentes son permisos, consumo sin límite y reglas que solo cuida la pantalla.
 */
const MISUSE = {
  ajeno: 'alguien sin sesión, sin permiso o con el dato de otra persona',
  repetido: 'la misma acción dos veces, seguidas o al mismo tiempo',
  invalido: 'un valor que la pantalla no dejaría enviar: negativo, enorme, de otro tipo o calculado por quien lo envía',
  cortado: 'algo falla a la mitad o un servicio no responde',
  expuesto: 'la respuesta o el error muestra más de lo necesario',
  exceso: 'muchos datos o muchas peticiones',
} as const;
type Kind = keyof typeof MISUSE;
const KINDS = Object.keys(MISUSE) as Kind[];

export const misuseSchema = z.strictObject({
  kind: z.enum(KINDS as [Kind, ...Kind[]]),
  /** El criterio que lo prueba. null: no aplica, y `why` dice por qué. */
  criterion: z.string().regex(/^C\d+$/).nullable(),
  why: text(200),
});
type Misuse = z.infer<typeof misuseSchema>;
interface Guarded {
  readonly criteria: readonly { readonly id: string }[];
  readonly misuse: readonly Misuse[];
}

/** Más allá de esto el ticket es demasiado grande. Los de mal uso se cuentan aparte. */
const MAX_NORMAL = 5;

/** Ningún mal uso se queda sin respuesta, y cada uno que aplica tiene un criterio y por eso una prueba. */
export function misuseProblem({ criteria, misuse }: Guarded): string | null {
  const wrong = KINDS.filter((kind) => misuse.filter((item) => item.kind === kind).length !== 1);
  if (wrong.length > 0) return `en \`misuse\` cada tipo va una sola vez. Revisa: ${wrong.map((kind) => `${kind} (${MISUSE[kind]})`).join('; ')}`;
  const invented = misuse.find(({ criterion }) => criterion !== null && !criteria.some(({ id }) => id === criterion));
  if (invented !== undefined) return `\`misuse\` nombra ${invented.criterion ?? ''}, que no es un criterio del ticket`;
  const normal = criteria.filter(({ id }) => !misuse.some(({ criterion }) => criterion === id));
  if (normal.length === 0) return 'todos los criterios son de mal uso. Falta el que dice para qué sirve el cambio';
  return normal.length > MAX_NORMAL ? `tiene ${normal.length} criterios sin contar los de mal uso y el tope es ${MAX_NORMAL}. Divídelo` : null;
}

/** Qué mal uso se espera según lo que el programa vio en el código. */
const EXPECTED: readonly (readonly [RegExp, readonly Kind[]])[] = [
  [/entrada al servidor|recibe archivos/, ['ajeno', 'invalido']],
  [/mueve dinero/, ['repetido', 'invalido', 'cortado']],
  [/quién puede entrar|datos personales/, ['ajeno', 'expuesto']],
  [/permisos de la base|sesiones o contraseñas/, ['ajeno']],
];

/** El ticket dijo que algo no aplicaba y el código construido sugiere que sí. No bloquea: lo ve la persona. */
export function doubtful({ misuse }: Pick<Guarded, 'misuse'>, sensitive: readonly string[]): string[] {
  const expected = new Set(EXPECTED.filter(([seen]) => sensitive.some((line) => seen.test(line))).flatMap(([, kinds]) => kinds));
  return misuse
    .filter(({ kind, criterion }) => criterion === null && expected.has(kind))
    .map(({ kind, why }) => `El cambio toca una parte delicada, pero nadie probó este mal uso: ${MISUSE[kind]}. El plan decía: ${why}`);
}

export const misuseText = ({ misuse }: Pick<Guarded, 'misuse'>): string[] =>
  misuse.map(({ kind, criterion, why }) => (criterion === null ? `No aplica: ${MISUSE[kind]}. ${why}` : `${criterion} prueba esto: ${MISUSE[kind]}`));
