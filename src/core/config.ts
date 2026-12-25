import { z } from 'zod';

const command = z.strictObject({ name: z.string().min(1), run: z.string().min(1) });
const agent = z.strictObject({ model: z.string().min(1), maxUsd: z.number().positive() });

export const configSchema = z.strictObject({
  claude: z.string().min(1),
  setup: z.string().nullable(),
  gates: z.array(command).min(1),
  acceptance: z.string().min(1),
  paths: z.strictObject({
    builder: z.array(z.string()).min(1),
    testAuthor: z.array(z.string()).min(1),
    guards: z.array(z.string()).min(1),
  }),
  risk: z.strictObject({ high: z.array(z.string()), medium: z.array(z.string()) }),
  limits: z.strictObject({
    attempts: z.int().min(1).max(5),
    instructionChars: z.int().positive(),
    specChars: z.int().positive(),
    minutes: z.number().positive(),
  }),
  agents: z.strictObject({ planner: agent, testAuthor: agent, builder: agent, verifier: agent }),
});
export type Config = z.infer<typeof configSchema>;
export type Role = keyof Config['agents'];
