import { isIP } from 'node:net';
import { type Fact, pageText, type Proof, quoteFound } from '../core/sources.ts';

const MAX_REDIRECTS = 4;
const MAX_BYTES = 4_000_000;

/** Las direcciones las escribe un agente: nunca se consulta el propio computador ni la red local. */
export function isPublic(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, username, port } = new URL(address);
  const local = !hostname.includes('.') || /\.(local|localhost|internal|lan|home|arpa)$/i.test(hostname);
  return protocol === 'https:' && port === '' && username === '' && !local && isIP(hostname) === 0 && !hostname.startsWith('[');
}

type Page = { readonly text: string } | { readonly proof: 'closed' | 'broken' };
export type Get = (address: string) => Promise<Response>;
const get: Get = (address) => fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(45_000), headers: { accept: 'text/html,text/plain' } });

/** Una página lenta o que corta la conexión puede existir. Solo un nombre que nadie registró es una fuente falsa. */
const unreachable = (error: unknown): Page => {
  const { code } = (error instanceof Error ? (error.cause ?? {}) : {}) as { code?: string };
  return { proof: code === 'ENOTFOUND' ? 'broken' : 'closed' };
};

async function read(address: string, open: Get): Promise<Page> {
  let next = address;
  for (let step = 0; step <= MAX_REDIRECTS; step++) {
    // Se mira en cada salto: una página pública puede mandar a una dirección interna.
    if (!isPublic(next)) return { proof: 'broken' };
    const response = await open(next).catch(unreachable);
    if (!(response instanceof Response)) return response;
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || location === null) return content(response);
    await response.body?.cancel();
    next = new URL(location, next).href;
  }
  return { proof: 'closed' };
}

const isGone = (status: number): boolean => status === 404 || status === 410 || status >= 500;
const isText = (headers: Headers): boolean => /text\/|xhtml/.test(headers.get('content-type') ?? '') && Number(headers.get('content-length')) <= MAX_BYTES;

/** Un sitio que exige sesión o bloquea programas existe: lo comprueba la persona. */
async function content(response: Response): Promise<Page> {
  if (response.status !== 200 || !isText(response.headers)) {
    await response.body?.cancel();
    return { proof: isGone(response.status) ? 'broken' : 'closed' };
  }
  const text = pageText(await response.text().catch(() => ''));
  // Muy poco texto: la página se arma con código en el navegador.
  return text.trim().length < 500 ? { proof: 'closed' } : { text };
}

/** Busca cada frase en su página. Una fuente que abre no basta: debe decir lo que el agente dice que dice. */
export async function checkFacts(facts: readonly Pick<Fact, 'url' | 'quote'>[], open: Get = get): Promise<Proof[]> {
  const pages = new Map(await Promise.all([...new Set(facts.map(({ url }) => url))].map(async (url) => [url, await read(url, open)] as const)));
  return facts.map(({ url, quote }) => {
    const page = pages.get(url) ?? { proof: 'broken' };
    if ('proof' in page) return page.proof;
    return quoteFound(quote, page.text) ? 'found' : 'missing';
  });
}
