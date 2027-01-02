import { z } from 'zod';

/** Todo lo que la persona ha pedido cambiar en una propuesta, de lo más viejo a lo más nuevo. */
export const askedSchema = z.array(z.string()).optional();
type Asked = z.infer<typeof askedSchema>;

/** Solo cuenta lo que dijo la persona: un choque al integrar no es algo que ella pidió. */
export const ask = (correction: string, asked: Asked): { readonly correction: string; readonly asked: string[] } => ({ correction, asked: [...(asked ?? []), correction] });

/** Lo nuevo primero. Lo anterior viaja también: si no, al corregir una cosa se pierde otra que ya estaba arreglada. */
export function correctionText(correction: string | null, asked: Asked): string | null {
  const before = (asked ?? []).filter((item) => item !== correction);
  if (correction === null || before.length === 0) return correction;
  return `${correction}\n\nAntes ya había pedido esto, y se debe seguir cumpliendo. Si algo se contradice, manda lo más nuevo, que va al final:\n${before.map((item) => `- ${item}`).join('\n')}`;
}

/** Para que la persona revise que no se perdió nada de lo que pidió. */
export const askedText = (asked: Asked): string => ((asked ?? []).length === 0 ? '' : `\n\nLo que has pedido hasta ahora, y debe cumplirse:\n${(asked ?? []).map((item) => `- ${item}`).join('\n')}`);
