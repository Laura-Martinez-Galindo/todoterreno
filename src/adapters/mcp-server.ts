import { createInterface } from 'node:readline';
import { z } from 'zod';

type Content = { readonly type: 'text'; readonly text: string } | { readonly type: 'image'; readonly data: string; readonly mimeType: string };
export const words = (text: string): Content => ({ type: 'text', text });
export const picture = (png: Buffer): Content => ({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });

/** Una herramienta para un agente. `run` valida lo que recibe con `input`. */
interface Tool {
  readonly name: string;
  readonly description: string;
  readonly input: z.ZodType;
  readonly run: (input: unknown) => Promise<readonly Content[]>;
}

const callSchema = z.object({ name: z.string(), arguments: z.unknown() });
const messageSchema = z.object({ id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.unknown().optional() });
type Message = z.infer<typeof messageSchema>;

async function answer(name: string, tools: readonly Tool[], { method, params }: Message): Promise<object> {
  if (method === 'initialize') return { protocolVersion: z.object({ protocolVersion: z.string() }).parse(params).protocolVersion, capabilities: { tools: {} }, serverInfo: { name, version: '1' } };
  if (method === 'tools/list') return { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input, { target: 'draft-7', io: 'input' }) })) };
  if (method !== 'tools/call') return {};
  try {
    const call = callSchema.parse(params);
    const tool = tools.find((item) => item.name === call.name);
    if (tool === undefined) throw new Error(`No existe la herramienta ${call.name}`);
    return { content: await tool.run(call.arguments ?? {}) };
  } catch (error) {
    return { isError: true, content: [words(error instanceof Error ? error.message : String(error))] };
  }
}

/** Atiende a Claude Code por la entrada y salida estándar, una petición a la vez. */
export async function serve(name: string, tools: readonly Tool[]): Promise<void> {
  for await (const line of createInterface({ input: process.stdin })) {
    if (line.trim() === '') continue;
    const message = messageSchema.parse(JSON.parse(line));
    // Un aviso no lleva número y no se responde.
    if (message.id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result: await answer(name, tools, message) })}\n`);
  }
}
