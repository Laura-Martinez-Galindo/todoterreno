import { z } from 'zod';

const resultSchema = z.object({
  type: z.literal('result'),
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  total_cost_usd: z.number().default(0),
  duration_ms: z.number().default(0),
});
type Result = z.infer<typeof resultSchema>;

/** Claude Code avisa así cómo va el uso del plan. `resetsAt` viene en segundos. */
const limitSchema = z.object({ type: z.literal('rate_limit_event'), rate_limit_info: z.object({ status: z.string(), resetsAt: z.number().optional() }) });

const textPart = z.object({ type: z.literal('text'), text: z.string() });
const toolResults = z.object({
  type: z.literal('user'),
  message: z.object({ content: z.array(z.unknown()) }),
});
const toolResult = z.object({ type: z.literal('tool_result'), content: z.union([z.string(), z.array(z.unknown())]), tool_use_id: z.string().optional() });
const toolUses = z.object({ type: z.literal('assistant'), message: z.object({ content: z.array(z.unknown()) }) });
const searchUse = z.object({ type: z.literal('tool_use'), id: z.string(), name: z.enum(['Grep', 'Glob']) });

const lines = (stdout: string): unknown[] =>
  stdout.split('\n').flatMap((line): unknown[] => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });

const length = (content: string | readonly unknown[]): number =>
  typeof content === 'string' ? content.length : content.reduce<number>((total, part) => total + (textPart.safeParse(part).data?.text.length ?? 0), 0);

export const resultOf = (stdout: string): Result | undefined => lines(stdout).map((line) => resultSchema.safeParse(line).data).findLast((line) => line !== undefined);

/** Cuándo vuelve el plan, si lo último que dijo Claude Code es que se acabó. */
export function planBackAt(stdout: string): Date | null {
  const last = lines(stdout).map((line) => limitSchema.safeParse(line).data?.rate_limit_info).findLast((info) => info !== undefined);
  return last?.status === 'rejected' && last.resetsAt !== undefined ? new Date(last.resetsAt * 1000) : null;
}

/** Caracteres que el agente leyó con sus herramientas: archivos del proyecto o páginas. Lo que le dio la fábrica no cuenta. `searched` es la parte que se fue en buscar dónde está algo. */
export function readChars(stdout: string): { readonly read: number; readonly searched: number } {
  const all = lines(stdout);
  const searches = new Set(all.flatMap((line) => toolUses.safeParse(line).data?.message.content ?? []).flatMap((part) => searchUse.safeParse(part).data?.id ?? []));
  const results = all.flatMap((line) => toolResults.safeParse(line).data?.message.content ?? []).flatMap((part) => toolResult.safeParse(part).data ?? []);
  const count = (items: typeof results): number => items.reduce((total, { content }) => total + length(content), 0);
  return { read: count(results), searched: count(results.filter(({ tool_use_id: id }) => id !== undefined && searches.has(id))) };
}

/** El motivo que da Claude Code, como falta de saldo o de sesión; si no lo hay, el comienzo de la salida. */
export function failureReason(stdout: string, stderr: string): string {
  const found = resultOf(stdout);
  return found === undefined ? (stderr || stdout).slice(0, 500) : (found.result ?? 'sin detalle');
}
