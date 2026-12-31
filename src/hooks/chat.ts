import { text } from 'node:stream/consumers';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { ready } from '../chat.ts';
import { type Context, openContext } from '../context.ts';
import { replyOf, shortcutProblem } from '../core/chat.ts';

/**
 * Lo corre Claude Code, no Claude: antes de preguntar comprueba que la pregunta sea la del programa,
 * y después guarda lo que contestó la persona. Así Claude no redacta la pregunta ni copia la respuesta.
 */
const questionSchema = z.looseObject({ question: z.string() });
const eventSchema = z.object({
  hook_event_name: z.string(),
  cwd: z.string(),
  tool_name: z.string(),
  tool_input: z.looseObject({ questions: z.array(questionSchema).default([]), answers: z.record(z.string(), z.string()).optional(), command: z.string().optional() }),
  tool_response: z.unknown().optional(),
});
type Event = z.infer<typeof eventSchema>;
const answeredSchema = z.object({ answers: z.record(z.string(), z.string()).default({}), annotations: z.record(z.string(), z.object({ notes: z.string().optional() })).default({}) });

/** Solo las preguntas de la fábrica llevan esta marca. Claude puede preguntar lo demás como quiera. */
const MARK = /\[[\da-f]{8}\]$/;

const isSame = ({ multiSelect = false, ...given }: z.infer<typeof questionSchema>, own: object): boolean => isDeepStrictEqual({ ...given, multiSelect }, JSON.parse(JSON.stringify(own)));

export async function before({ cwd, tool_input: { questions, answers, command } }: Event): Promise<string | null> {
  if (command !== undefined) return shortcutProblem(command);
  const ours = questions.filter(({ question }) => MARK.test(question));
  if (ours.length === 0) return null;
  if (Object.keys(answers ?? {}).length > 0) return 'La respuesta la escribe la persona, no tú. Quita `answers`.';
  const items = await ready(await openContext(cwd, () => undefined));
  return ours.every((question) => items.some((item) => isSame(question, item.question)))
    ? null
    : 'La pregunta no es la que escribió la fábrica, o algo cambió. Corre «preguntar» otra vez y copia el JSON sin tocarlo.';
}

/** Guarda una respuesta. Lee todo de nuevo: la anterior pudo cambiar lo que sigue. */
async function keep(question: string, given: string, written: string, deps: Context): Promise<string> {
  const [answer, note] = [given.trim(), written.trim()];
  const id = question.split(':')[0] ?? '';
  const item = (await ready(deps)).find((entry) => entry.question.question === question);
  if (item === undefined) return `${id}: NO se guardó. Algo cambió mientras contestaba. Corre «preguntar» otra vez.`;
  const reply = answer === '' ? null : replyOf(item, answer, note);
  if (reply === null) return `${id}: quedó pendiente. Para seguir con las demás: preguntar "${id}"`;
  await item.apply(reply);
  return `${id}: guardé su respuesta. ${reply.accept ? 'Aceptó' : 'No aceptó'}: ${[answer, note].filter((part) => part !== '').join('. ')}`;
}

export async function after({ cwd, tool_input: { questions }, tool_response }: Event): Promise<string | null> {
  const ours = questions.filter(({ question }) => MARK.test(question));
  if (ours.length === 0) return null;
  const given = answeredSchema.safeParse(tool_response);
  if (!given.success) return 'No se guardó nada: no pude leer la respuesta de Claude Code. La persona puede contestar en la terminal con: factory decidir';
  const { answers, annotations } = given.data;
  const lines: string[] = [];
  const deps = await openContext(cwd, (message) => lines.push(message));
  for (const { question } of ours) lines.push(await keep(question, answers[question] ?? '', annotations[question]?.notes ?? '', deps));
  return `${lines.join('\n')}\nCorre «preguntar» por si falta algo más y, si no, «seguir».`;
}

async function run(event: Event): Promise<object | null> {
  if (event.hook_event_name === 'PreToolUse') {
    const problem = await before(event);
    return problem === null ? null : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: problem } };
  }
  // Un fallo aquí no puede pasar por una respuesta guardada.
  const message = await after(event).catch((error: unknown) => `La respuesta NO se guardó: ${error instanceof Error ? error.message : String(error)}`);
  return message === null ? null : { systemMessage: message, hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: message } };
}

if (import.meta.main) {
  const result = await run(eventSchema.parse(JSON.parse(await text(process.stdin))));
  if (result !== null) console.log(JSON.stringify(result));
}
