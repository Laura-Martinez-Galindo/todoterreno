import { z } from 'zod';
import { answerSchema, caseDraftSchema, improvementDraftSchema } from './evals.ts';

/** Lo que recibe y entrega quien mide a los demás agentes. No trabaja en el proyecto de la persona. */
export const EVALUATOR = {
  judge: {
    role: 'evaluator', tools: 'read', artifact: 'respuestas con cita', usedBy: ['programa'],
    receives: z.strictObject({ delivery: z.string(), questions: z.array(z.strictObject({ id: z.string(), question: z.string() })).min(1) }),
    delivers: z.strictObject({ answers: z.array(answerSchema) }),
  },
  case: {
    role: 'evaluator', tools: 'read', artifact: 'caso de prueba inventado', usedBy: ['programa', 'persona'],
    receives: z.strictObject({ correction: z.string(), delivery: z.string(), rejected: z.string().nullable() }),
    delivers: caseDraftSchema,
  },
  improve: {
    role: 'evaluator', tools: 'read', artifact: 'cambio de instrucciones', usedBy: ['programa', 'persona'],
    receives: z.strictObject({
      files: z.array(z.strictObject({ file: z.string(), text: z.string() })).min(1),
      failures: z.array(z.string()).min(1), rejected: z.array(z.string()),
    }),
    delivers: improvementDraftSchema,
  },
} as const;
