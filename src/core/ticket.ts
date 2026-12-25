import { z } from 'zod';

const riskSchema = z.enum(['low', 'medium', 'high']);
export type Risk = z.infer<typeof riskSchema>;

const draftSchema = z.strictObject({
  title: z.string().min(5).max(100),
  problem: z.string().min(10).max(1500),
  criteria: z
    .array(z.strictObject({ id: z.string().regex(/^C\d+$/), text: z.string().min(10).max(400) }))
    .min(1)
    .max(8),
  outOfScope: z.array(z.string().max(300)).max(8),
  interfaces: z.array(z.string().max(500)).max(10),
  files: z.array(z.string().min(1)).min(1).max(15),
  risk: riskSchema,
});
export type TicketDraft = z.infer<typeof draftSchema>;

export const planSchema = z.strictObject({ tickets: z.array(draftSchema).min(1).max(5) });

export const ticketSchema = draftSchema.extend({
  id: z.string().regex(/^T\d{3,}$/),
  spec: z.string().nullable(),
});
export type Ticket = z.infer<typeof ticketSchema>;

export const reportSchema = z.strictObject({
  findings: z.array(
    z.strictObject({
      criterion: z.string(),
      problem: z.string().min(10),
      reproduction: z.string().min(10),
    }),
  ),
});
export type Finding = z.infer<typeof reportSchema>['findings'][number];
