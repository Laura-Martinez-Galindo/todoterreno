import { z } from 'zod';
import type { Role } from './config.ts';
import type { State } from './state.ts';

/** Lo que costó y leyó una sesión de un agente. */
export const sessionSchema = z.object({
  at: z.string(),
  step: z.string(),
  role: z.string(),
  /** 2 si fue una entrega devuelta. */
  attempt: z.int(),
  usd: z.number(),
  seconds: z.number(),
  /** Caracteres de instrucciones y de entrada que puso la fábrica. */
  given: z.int(),
  /** Caracteres que el agente leyó por su cuenta: código, o páginas si es el investigador. */
  read: z.int(),
  /** De lo que leyó, cuánto fue buscar dónde está algo. Las sesiones viejas no lo dicen. */
  searched: z.int().optional(),
});
export type Session = z.infer<typeof sessionSchema>;

const ENOUGH = 5;
const OFTEN = 0.3;
const HEAVY = 0.5;
const NAMES: Readonly<Record<Role, string>> = {
  researcher: 'investigador', planner: 'planificador', architect: 'arquitecto', testAuthor: 'pruebas', designer: 'disenador', builder: 'constructor', qa: 'qa', red: 'rojo', blue: 'azul', evaluator: 'evaluador', releaser: 'publicacion',
};
const nameOf = (role: string): string => (role in NAMES ? NAMES[role as Role] : role);

interface RoleHealth {
  readonly role: string;
  readonly sessions: number;
  readonly usd: number;
  /** Parte de las entregas que hubo que devolver. */
  readonly returned: number;
  /** Parte del contexto que eran instrucciones y papeles, y no lo que el agente fue a leer. */
  readonly text: number;
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const share = (part: number, whole: number): number => (whole === 0 ? 0 : Math.min(1, part / whole));

function byRole(sessions: readonly Session[]): RoleHealth[] {
  return [...new Set(sessions.map(({ role }) => role))].map((role) => {
    const own = sessions.filter((session) => session.role === role);
    const again = own.filter(({ attempt }) => attempt > 1).length;
    return {
      role: nameOf(role), sessions: own.length, usd: sum(own.map(({ usd }) => usd)),
      returned: share(again, own.length - again),
      text: share(sum(own.map(({ given }) => given)), sum(own.map(({ given, read }) => given + read))),
    };
  });
}

interface Flow {
  readonly built: number;
  readonly firstTry: number;
  /** Qué control devolvió más tickets. */
  readonly sources: readonly (readonly [source: string, tickets: number])[];
}

function flowOf({ tickets }: Pick<State, 'tickets'>): Flow {
  const runs = tickets.flatMap(({ run }) => (run === null || run.status === 'cut' ? [] : [run]));
  const sources = new Map<string, number>();
  for (const { failures } of runs) for (const source of new Set(failures.map((failure) => failure.source))) sources.set(source, (sources.get(source) ?? 0) + 1);
  return { built: runs.length, firstTry: runs.filter(({ failures, status }) => failures.length === 0 && status === 'ready').length, sources: [...sources].sort((a, b) => b[1] - a[1]) };
}

/** Dónde conviene mejorar el sistema. Son cuentas, no opiniones: con pocos datos no dice nada. */
function advice(roles: readonly RoleHealth[], { built, sources }: Flow): string[] {
  const enough = roles.filter(({ sessions, role }) => sessions >= ENOUGH && role !== 'evaluador');
  const top = sources[0];
  return [
    ...enough.filter(({ returned }) => returned > OFTEN).map(({ role, returned }) => `Al agente «${role}» se le devuelve ${percent(returned)} de sus entregas. Mídelo: factory mejorar ${role}`),
    ...enough.filter(({ text }) => text > HEAVY).map(({ role, text }) => `El agente «${role}» gasta ${percent(text)} de su contexto en instrucciones y papeles, no en código. Conviene recortarlos`),
    ...(top !== undefined && built >= ENOUGH && top[1] / built > OFTEN ? [`«${top[0]}» devolvió ${top[1]} de ${built} tickets. Falta prevenirlo antes, con una regla o en la planeación`] : []),
  ];
}

const percent = (value: number): string => `${Math.round(value * 100)} %`;

/** Dice si valdría la pena darles un mapa del código. */
function searchText(sessions: readonly Session[]): string[] {
  const known = sessions.filter(({ searched }) => searched !== undefined);
  if (known.length < ENOUGH) return [];
  return [`Buscar dónde está cada cosa ocupó ${percent(share(sum(known.map(({ searched = 0 }) => searched)), sum(known.map(({ given, read }) => given + read))))} del contexto.`];
}

export function healthText(sessions: readonly Session[], state: Pick<State, 'tickets'>): string {
  const roles = byRole(sessions);
  const flow = flowOf(state);
  const tips = advice(roles, flow);
  return [
    `Tickets construidos: ${flow.built}. Salieron bien al primer intento: ${flow.firstTry}.`,
    ...(flow.sources.length > 0 ? [`Qué los devolvió:\n${flow.sources.map(([source, count]) => `- ${source}: ${count}`).join('\n')}`] : []),
    ...(roles.length > 0 ? [`Por agente:\n${roles.map(({ role, sessions: count, usd, returned, text }) => `- ${role}: ${count} sesiones, ${usd.toFixed(2)} USD, ${percent(returned)} devueltas, ${percent(text)} del contexto en instrucciones y papeles`).join('\n')}`] : []),
    ...searchText(sessions),
    tips.length > 0 ? `Qué mejorar:\n${tips.map((tip) => `- ${tip}`).join('\n')}` : `Todavía no hay una mejora clara. Hacen falta al menos ${ENOUGH} sesiones de un agente para opinar.`,
  ].join('\n\n');
}
