import { isIP } from 'node:net';

/** Las direcciones las escribe un agente: nunca se consulta el propio computador ni la red local. */
export function isPublic(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, username, port } = new URL(address);
  const local = !hostname.includes('.') || /\.(local|localhost|internal|lan|home|arpa)$/i.test(hostname);
  return protocol === 'https:' && port === '' && username === '' && !local && isIP(hostname) === 0 && !hostname.startsWith('[');
}

/** Un sitio que exige sesión o bloquea programas existe. Solo se marca lo que no responde o no está. */
export async function brokenLinks(addresses: readonly string[]): Promise<string[]> {
  const results = await Promise.all(addresses.map(async (address) => ({ address, ok: await opens(address) })));
  return results.filter(({ ok }) => !ok).map(({ address }) => address);
}

async function opens(address: string): Promise<boolean> {
  if (!isPublic(address)) return false;
  try {
    const { status, body } = await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    await body?.cancel();
    return status !== 404 && status !== 410 && status < 500;
  } catch {
    return false;
  }
}
