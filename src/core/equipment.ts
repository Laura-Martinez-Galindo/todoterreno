import { z } from 'zod';
import { text } from './fields.ts';

/** Quien puede abrir archivos del proyecto. El evaluador y los equipos rojo y azul trabajan solo con el cambio, para que nada los incline. */
export const INSIDE = ['planner', 'architect', 'testAuthor', 'designer', 'builder', 'qa', 'releaser'] as const;
const isPage = (where: string): boolean => where.startsWith('https://');

/** Algo que un agente debe conocer de este proyecto y que ninguna fábrica genérica trae: una norma, un manual, una guía de marca. */
export const resourceSchema = z
  .strictObject({
    /** Archivo del repositorio, o página si es para el investigador. */
    where: z.string().min(1).max(300),
    /** De qué trata y cuándo abrirlo. Es lo único que ocupa contexto si no hace falta. */
    about: text(200),
    agents: z.array(z.enum([...INSIDE, 'researcher'])).min(1),
  })
  .refine(({ where, agents }) => agents.every((agent) => (agent === 'researcher') === isPage(where)), 'el investigador solo abre páginas https y los demás solo archivos del proyecto: sepáralo en dos')
  .refine(({ where }) => isPage(where) || !/^\.?factory\/|^[/\\~]|^[a-z]:|(^|[/\\])\.\.([/\\]|$)/i.test(where), 'debe ser una ruta dentro del proyecto y fuera de factory/');
export type Resource = z.infer<typeof resourceSchema>;

/**
 * Un servidor MCP para los agentes que lo necesitan. Corre en este computador con los permisos de la persona.
 * El investigador no puede tener uno: juntaría datos del proyecto con internet.
 */
export const serverSchema = z.strictObject({
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
  /** Nombres de las variables que necesita. Nunca sus valores. */
  env: z.array(z.string().regex(/^[A-Za-z_]\w*$/, 'escribe solo el nombre de la variable')).default([]),
  /** Herramientas permitidas, una por una. Las demás se niegan. */
  tools: z.array(z.string().regex(/^[\w-]+$/)).min(1).max(12),
  agents: z.array(z.enum(INSIDE)).min(1),
});

interface Equipment {
  readonly resources: readonly Resource[];
  readonly mcp: Readonly<Record<string, z.infer<typeof serverSchema>>>;
}

/** La lista de lo que hay para ese rol. El agente abre solo lo que su tarea pide. */
export function resourcesText({ resources }: Pick<Equipment, 'resources'>, role: string): string | null {
  const own = resources.filter(({ agents }) => agents.some((agent) => agent === role));
  return own.length === 0 ? null : `## Conocimiento de este proyecto\nAbre solo lo que tu tarea necesite:\n${own.map(({ where, about }) => `- ${where}: ${about}`).join('\n')}`;
}

export interface Servers {
  /** Configuración en el formato de Claude Code. */
  readonly config: string;
  readonly tools: readonly string[];
}
export function serversFor({ mcp }: Pick<Equipment, 'mcp'>, role: string): Servers | null {
  const own = Object.entries(mcp).filter(([, { agents }]) => agents.some((agent) => agent === role));
  if (own.length === 0) return null;
  const mcpServers = Object.fromEntries(own.map(([name, { command, args, env }]) => [name, { command, args, env: Object.fromEntries(env.map((variable) => [variable, `\${${variable}}`])) }]));
  return { config: JSON.stringify({ mcpServers }), tools: own.flatMap(([name, { tools }]) => tools.map((tool) => `mcp__${name}__${tool}`)) };
}
