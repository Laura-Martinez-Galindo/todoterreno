import { z } from 'zod';

const command = z.strictObject({ name: z.string().min(1), run: z.string().min(1) });
const agent = z.strictObject({ model: z.string().min(1), maxUsd: z.number().positive() });
const paths = z.array(z.string()).min(1);

export const configSchema = z.strictObject({
  claude: z.string().min(1),
  /** Archivo corto que solo edita la persona: lo que nunca se construye y las reglas del negocio. */
  charter: z.string().nullable(),
  setup: z.string().nullable(),
  gates: z.array(command).min(1),
  acceptance: z.strictObject({ run: z.string().min(1), paths }),
  /** Pruebas y reglas que nacieron de fallos anteriores. */
  lessons: z.strictObject({ run: z.string().min(1), paths }),
  /** Tipos, interfaces y reglas de dependencias. Solo el arquitecto los edita. */
  contracts: z.array(z.string()),
  /** Perfiles del constructor. `factory:x` carga skills/x.md del motor; lo demás es una ruta del proyecto. */
  profiles: z.record(z.string(), z.strictObject({ paths, skills: z.array(z.string()) })),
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
    builder: agent,
    qa: agent,
    /** Mide a los demás agentes y propone cambios a sus instrucciones. */
    evaluator: agent.default({ model: 'opus', maxUsd: 2 }),
  }),
});
export type Config = z.infer<typeof configSchema>;
export type Role = keyof Config['agents'];
