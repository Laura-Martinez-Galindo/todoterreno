import { z } from 'zod';
import type { Resource } from './equipment.ts';
import { INSIDE } from './equipment.ts';
import { text } from './fields.ts';
import type { Proof } from './sources.ts';

const agents = z.array(z.enum(INSIDE)).min(1);
const learnedSchema = z.strictObject({
  claim: text(300),
  url: z.string().startsWith('https://').max(500),
  /** Copiada de la página: el programa la busca. */
  quote: text(250),
  date: text(40),
});
type Learned = z.infer<typeof learnedSchema>;

/** Lo que le falta saber a la fábrica para trabajar bien en este negocio. */
export const equipSchema = z.strictObject({
  documents: z.array(z.strictObject({ title: text(80), about: text(200), agents, facts: z.array(learnedSchema).min(2).max(10) })).max(6),
  /** Sitios donde el investigador debe empezar. */
  pages: z.array(z.strictObject({ url: z.string().startsWith('https://').max(300), about: text(200) })).max(8),
  /** Servidores MCP que valdría la pena revisar. Nunca se instalan solos. */
  tools: z.array(z.strictObject({ name: text(60), url: z.string().startsWith('https://').max(300), why: text(300), agents })).max(3),
  /** Lo que solo sabe la persona. */
  missing: z.array(text(300)).max(6),
});
export type Equip = z.infer<typeof equipSchema>;
export type Document = Equip['documents'][number];

export const KNOWLEDGE = 'docs/conocimiento';

/** Solo queda lo que el programa encontró en su página. Un documento con menos de dos datos comprobados no enseña nada. */
export function provenOnly(documents: readonly Document[], proofs: ReadonlyMap<Learned, Proof>): Document[] {
  return documents.map((document) => ({ ...document, facts: document.facts.filter((fact) => proofs.get(fact) === 'found') })).filter(({ facts }) => facts.length >= 2);
}

export const documentPath = ({ title }: Pick<Document, 'title'>): string =>
  `${KNOWLEDGE}/${title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '')}.md`;

export const documentText = ({ title, about, facts }: Document, today: string): string =>
  `# ${title}\n\n${about}\n\n${facts.map(({ claim, url, date }) => `- ${claim} ([fuente](${url}), ${date})`).join('\n')}\n\nComprobado el ${today}. Si algo cambió, corrígelo aquí.\n`;

/** Los recursos nuevos, sin repetir los que el proyecto ya tiene. */
export function resourcesOf(documents: readonly Document[], pages: Equip['pages'], current: readonly Resource[]): Resource[] {
  const found: Resource[] = [
    ...documents.map((document) => ({ where: documentPath(document), about: document.about, agents: document.agents })),
    ...pages.map(({ url, about }) => ({ where: url, about, agents: ['researcher' as const] })),
  ];
  return [...current, ...found.filter(({ where }) => !current.some((resource) => resource.where === where))];
}

export const documentPreview = (document: Document): string => `${documentText(document, 'hoy')}\nLo leerían: ${document.agents.join(', ')}`;
