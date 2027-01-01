import { z } from 'zod';
import { resourceSchema, serverSchema } from './equipment.ts';
import { isolationSchema } from './isolation.ts';
import { releaseConfigSchema } from './release.ts';

const command = z.strictObject({ name: z.string().min(1), run: z.string().min(1) });
/** Lo que falte lo pone el motor, paso por paso, en `core/models.ts`. */
const agent = z.strictObject({ model: z.string().min(1).optional(), effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(), maxUsd: z.number().positive().optional() }).optional();
const paths = z.array(z.string()).min(1);

export const appSchema = z.strictObject({
  /** Comando que abre la aplicación en este computador, con datos de prueba. */
  start: z.string().min(1),
  url: z.string().regex(/^http:\/\/(localhost|127\.0\.0\.1):\d+(\/|$)/, 'debe ser una dirección de este computador, con su puerto'),
  waitSeconds: z.int().min(1).max(300).default(60),
  browser: z.enum(['chrome', 'msedge']).default('chrome'),
  /** Otros sitios que la aplicación necesita para verse, como `fonts.gstatic.com:443`. El resto se bloquea. */
  allowedHosts: z.array(z.string().regex(/^[a-z0-9.-]+:\d+$/)).default([]),
});
export type AppConfig = z.infer<typeof appSchema>;

export const configSchema = z.strictObject({
  claude: z.string().min(1),
  /** Ficha del proyecto, corta y escrita por la persona: negocio, tamaño, datos delicados y reglas. Cada agente lee solo su parte. */
  charter: z.string().nullable(),
  setup: z.string().nullable(),
  /** DESIGN.md del proyecto: colores, letras y espacios. La fábrica lo crea con la primera pantalla que escoge la persona. null: no usa. */
  style: z.string().endsWith('.md').nullable().default(null),
  /** Variables de este computador que necesitan los controles y la aplicación. Las demás no les llegan: podrían ser claves. */
  env: z.array(z.string()).default([]),
  /** Corre los controles y la aplicación, que son código de agentes, en un contenedor de Docker que solo ve la copia de trabajo. null: corren con tus permisos. */
  isolation: isolationSchema.nullable().default(null),
  /** Vacío solo en un proyecto nuevo: se puede decidir, pero no construir. */
  gates: z.array(command),
  acceptance: z.strictObject({
    run: z.string().min(1),
    /** Corre solo las pruebas cuyo nombre contiene `{name}`. Con null se comprueban todas juntas, que es más débil. */
    one: z.string().includes('{name}').nullable().default(null),
    paths,
    /** Une ticket y criterio en el nombre de cada prueba: `T001-C1`, o `T001_C1` donde el nombre es una función. */
    separator: z.enum(['-', '_']).default('-'),
    /** Dónde van las pruebas E2E. Si existe, cada criterio que se ve en pantalla debe tener una. */
    e2e: paths.nullable().default(null),
  }),
  /** Pruebas y reglas que nacieron de fallos anteriores. */
  lessons: z.strictObject({ run: z.string().min(1), paths }),
  /** Tipos, interfaces y reglas de dependencias. Solo el arquitecto los edita. */
  contracts: z.array(z.string()),
  /** Perfiles del constructor. `factory:x` carga skills/x.md del motor; lo demás es una ruta del proyecto. */
  profiles: z.record(z.string(), z.strictObject({ paths, skills: z.array(z.string()) })),
  /** Lo que un agente debe conocer de este proyecto. Recibe la lista y abre solo lo que necesita. */
  resources: z.array(resourceSchema).max(30).default([]),
  /** Servidores MCP propios del proyecto. El navegador de QA no va aquí: ya viene. */
  mcp: z.record(z.string().regex(/^[a-z][\w-]*$/), serverSchema).default({}),
  /** Cómo abrir la aplicación para que QA la use. null si el proyecto no se puede abrir en un navegador. */
  app: appSchema.nullable().default(null),
  /** Pull requests, controles en GitHub y publicación. null: todo queda en este computador. */
  release: releaseConfigSchema.nullable().default(null),
  /** Además de revisar el código, el equipo rojo ataca la aplicación abierta. Claude puede frenarlo por su filtro de seguridad. */
  liveAttack: z.boolean().default(false),
  risk: z.strictObject({ high: z.array(z.string()), medium: z.array(z.string()) }),
  limits: z.strictObject({
    attempts: z.int().min(1).max(5),
    openReviews: z.int().min(1),
    instructionChars: z.int().positive(),
    inputChars: z.int().positive(),
    minutes: z.number().positive(),
    /** Al superarlo, `seguir` no empieza otro paso. */
    usdPerSession: z.number().positive(),
  }),
  agents: z.strictObject({
    researcher: agent,
    planner: agent,
    architect: agent,
    testAuthor: agent,
    /** Propone las pantallas, las revisa ya abiertas y escribe el estilo. */
    designer: agent,
    builder: agent,
    qa: agent,
    /** Prepara GitHub y la publicación. Nunca tiene las claves ni publica. */
    releaser: agent,
    /** Busca huecos de seguridad en el cambio. */
    red: agent,
    /** Convierte cada ataque logrado en una prueba y propone la defensa. */
    blue: agent,
    /** Mide a los demás agentes y propone cambios a sus instrucciones. */
    evaluator: agent,
  }).default({}),
});
export type Config = z.infer<typeof configSchema>;
export type Role = keyof Config['agents'];
