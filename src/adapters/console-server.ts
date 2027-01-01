import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { configSchema } from '../core/config.ts';
import { trimOutput } from '../core/prompt.ts';
import { callFor } from './container.ts';
import { serve, words } from './mcp-server.ts';
import { cleanEnv, execute } from './process.ts';

/**
 * Herramienta para usar un programa de consola. El agente escoge los argumentos y lo que escribe, nunca el programa.
 * Claude Code la abre con: qué correr y dónde, y la carpeta de evidencias.
 */
const planSchema = z.strictObject({ run: z.string(), cwd: z.string(), seconds: z.number(), isolation: configSchema.shape.isolation, env: z.array(z.string()) }).strip();
const { run, cwd, seconds, isolation, env } = planSchema.parse(JSON.parse(process.argv[2] ?? ''));
const evidence = process.argv[3] ?? '';
const inputSchema = z.strictObject({
  argumentos: z.array(z.string().max(5000).refine((text) => !text.includes('\0'), 'no puede llevar un carácter nulo')).max(40).default([]).describe('Uno por posición, sin comillas de más'),
  entrada: z.string().max(50_000).default('').describe('Lo que la persona escribiría o mandaría por la entrada estándar'),
});
const MAX_RUNS = 80;
let count = 0;

/** Dentro del contenedor hay una consola de Linux. */
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

async function start(args: readonly string[]): Promise<Omit<Awaited<ReturnType<typeof callFor>>, 'shell'>> {
  const clean = cleanEnv(env);
  // Sin consola de por medio, un argumento no puede correr otra cosa.
  if (isolation === null) {
    const [file = '', ...first] = run.split(' ').filter((part) => part !== '');
    return { file, args: [...first, ...args], env: clean, stop: () => Promise.resolve() };
  }
  if ('windows' in isolation) throw new Error('Con la otra cuenta de Windows todavía no se puede usar un programa de consola. Revisa el código y dilo en tu informe');
  return callFor([run, ...args.map(quoted)].join(' '), isolation, { cwd, env: clean, named: env });
}

async function shoot(input: unknown): Promise<string> {
  const { argumentos, entrada } = inputSchema.parse(input);
  if (++count > MAX_RUNS) throw new Error(`Ya lo corriste ${MAX_RUNS} veces. Entrega lo que encontraste`);
  const call = await start(argumentos);
  const began = Date.now();
  const { code, stdout, stderr } = await execute(call.file, call.args, { cwd, env: call.env, input: entrada, timeoutMs: seconds * 1000 }).finally(call.stop);
  const late = Date.now() - began >= seconds * 1000 ? `\nSe cortó a los ${seconds} segundos: no había terminado` : '';
  const result = `Código de salida: ${code}${late}\n--- salida\n${stdout}\n--- errores\n${stderr}`;
  const name = `corrida-${count}.txt`;
  await writeFile(join(evidence, name), `${run} ${JSON.stringify(argumentos)}\n--- entrada\n${entrada}\n${result}\n`);
  return `Evidencia: ${name}\n${trimOutput(result)}`;
}

await serve('consola', [{ name: 'correr', description: `Corre «${run}» con los argumentos y la entrada que le des, y guarda el resultado como evidencia.`, input: inputSchema, run: async (input) => [words(await shoot(input))] }]);
