import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import type { Browser } from '../src/workflow/open-app.ts';

const fileSchema = z.object({ mcpServers: z.record(z.string(), z.object({ command: z.string(), args: z.array(z.string()) })) });
const replySchema = z.object({ id: z.number(), result: z.object({ content: z.array(z.object({ type: z.string(), text: z.string().optional() })).default([]), isError: z.boolean().default(false), tools: z.array(z.object({ name: z.string() })).default([]) }).optional() });

export interface Hands {
  /** Lo que dijo la herramienta. Con un error, empieza por «Error:». */
  use(tool: string, input?: object): Promise<string>;
  tools(): Promise<string[]>;
  close(): void;
}

/** Usa las herramientas de QA como lo haría Claude Code, sin gastar una sesión. */
export async function handsOf({ configFile }: Browser): Promise<Hands> {
  const [server] = Object.values(fileSchema.parse(JSON.parse(await readFile(configFile, 'utf8'))).mcpServers);
  if (server === undefined) throw new Error('No hay servidor');
  const child = spawn(server.command, server.args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map<number, (reply: z.infer<typeof replySchema>) => void>();
  createInterface({ input: child.stdout }).on('line', (line) => { const reply = replySchema.safeParse(JSON.parse(line)); if (reply.success) waiting.get(reply.data.id)?.(reply.data); });
  let id = 0;
  const send = (method: string, params: object) => new Promise<z.infer<typeof replySchema>>((resolve) => {
    waiting.set(++id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' } });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  return {
    async use(tool, input = {}) {
      const { result } = await send('tools/call', { name: tool, arguments: input });
      const text = result?.content.map((part) => part.text ?? `[${part.type}]`).join('\n') ?? '';
      return result?.isError === true ? `Error: ${text}` : text;
    },
    tools: async () => (await send('tools/list', {})).result?.tools.map(({ name }) => name) ?? [],
    close: () => { child.kill(); },
  };
}

/** Busca un botón por su nombre en la pantalla y lo oprime. */
export async function press(hands: Hands, name: string): Promise<void> {
  const ref = new RegExp(`button "${name}"[^\\n]*\\[ref=(\\w+)\\]`).exec(await hands.use('browser_snapshot'))?.[1];
  if (ref === undefined) throw new Error(`No está el botón ${name}`);
  const answer = await hands.use('browser_click', { element: name, ref, target: ref });
  if (answer.startsWith('Error')) throw new Error(answer);
}
