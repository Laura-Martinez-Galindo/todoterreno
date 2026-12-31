import { z } from 'zod';
import { text } from './fields.ts';

/** Un dato con la frase exacta de la página que lo dice: así el programa puede ir a buscarla. */
export const factSchema = z.strictObject({
  claim: text(300),
  url: z.string().startsWith('https://').max(500),
  /** Copiada de la página, en su idioma. */
  quote: text(250),
  /** `against` pone a prueba la opción: lo que diría quien no la recomienda. */
  stance: z.enum(['for', 'against']),
  /** Fecha de la página, o «sin fecha». */
  date: text(40),
});
export type Fact = z.infer<typeof factSchema>;

/** Un dato buscado antes de que existan las opciones: todavía no está a favor ni en contra de ninguna. */
export const evidenceSchema = factSchema.omit({ stance: true });
export type Evidence = z.infer<typeof evidenceSchema>;
export const evidenceDraftSchema = z.strictObject({ facts: z.array(evidenceSchema).min(3).max(8), unconfirmed: z.array(text(300)).max(5) });
/** `fact` es la posición del dato, desde 1. */
export const backingSchema = z.strictObject({ fact: z.int().min(1), stance: factSchema.shape.stance });

/** `found`: la frase está. `missing`: la página abre y no la tiene. `closed`: no se puede leer desde un programa. `broken`: no abre. */
export type Proof = 'found' | 'missing' | 'closed' | 'broken';

const ENTITIES: Readonly<Record<string, string>> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: '-', hellip: '...' };
const entity = (whole: string, name: string): string => {
  if (!name.startsWith('#')) return ENTITIES[name.toLowerCase()] ?? whole;
  const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
};

/** Lo que una persona leería en la página. */
export const pageText = (html: string): string =>
  html
    .replace(/<(script|style|noscript|template)\b[^]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[^]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[\da-f]+|\w+);/gi, entity);

/** Solo letras y números: comillas, guiones y etiquetas cambian al copiar. */
const letters = (content: string): string => content.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const MIN_LETTERS = 20;
/** Unos puntos suspensivos separan dos partes, y cada una debe estar. */
export function quoteFound(quote: string, page: string): boolean {
  const parts = quote.split(/\.{3}|…|\[[^\]]*\]/).map(letters).filter((part) => part !== '');
  const content = letters(page);
  return parts.join('').length >= MIN_LETTERS && parts.every((part) => content.includes(part));
}

const site = (url: string): string => new URL(url).hostname.split('.').slice(-2).join('.');

const ONE_SITE = 'Todo sale de un mismo sitio. Confirma con otra fuente que no dependa de esa';

/** Lo que se puede exigir sin leer las páginas. */
export function researchProblem(options: readonly { readonly name: string; readonly facts: readonly Fact[] }[]): string | null {
  for (const { name, facts } of options) {
    if (!facts.some(({ stance }) => stance === 'against')) return `«${name}» no tiene ningún dato en contra. Búscalo: toda opción pierde algo`;
    if (!facts.some(({ stance }) => stance === 'for')) return `«${name}» no tiene ningún dato a favor`;
  }
  const sites = new Set(options.flatMap(({ facts }) => facts.map(({ url }) => site(url))));
  return sites.size < 2 ? ONE_SITE : null;
}

export const evidenceProblem = (facts: readonly Evidence[]): string | null => (new Set(facts.map(({ url }) => site(url))).size < 2 ? ONE_SITE : null);

interface Backed {
  readonly name: string;
  readonly backing: readonly z.infer<typeof backingSchema>[];
}
/** Quien compara debe usar lo que se buscó, y no citar un dato que nadie trajo. Una opción sin respaldo se permite: la persona lo ve. */
export function backingProblem(options: readonly Backed[], total: number): string | null {
  const wrong = options.flatMap(({ name, backing }) => backing.filter(({ fact }) => fact > total).map(({ fact }) => `«${name}» usa el dato ${fact}, y solo hay ${total}`));
  if (wrong.length > 0) return wrong.join('. ');
  return total > 0 && options.every(({ backing }) => backing.length === 0) ? 'Ninguna opción usa los datos de `evidence`. Pon en `backing` los que la apoyan y los que la contradicen' : null;
}

export const quotesProblem = (facts: readonly Pick<Fact, 'url' | 'quote'>[], proofs: readonly Proof[]): string | null => {
  const wrong = facts.flatMap(({ url, quote }, index) => {
    if (proofs[index] === 'missing') return [`${url} no contiene «${quote}»`];
    return proofs[index] === 'broken' ? [`${url} no abre`] : [];
  });
  return wrong.length === 0 ? null : `${wrong.join('. ')}. Vuelve a abrir cada página y copia la frase exacta, o cambia el dato`;
};
