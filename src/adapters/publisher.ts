import { trimOutput } from '../core/prompt.ts';
import type { ReleaseConfig } from '../core/release.ts';
import type { Commands, Publisher } from '../workflow/ports.ts';

type Production = NonNullable<ReleaseConfig['production']>;

const EVERY = 5000;
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Corre los comandos que la persona dejó en la configuración. Es el único lugar que recibe sus claves de este computador. */
export function publisher({ run, url, version, waitSeconds, rollback }: Production, commands: Commands, repo: string, every = EVERY): Publisher {
  const read = async (address: string): Promise<{ ok: boolean; text: string }> => {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(15_000), headers: { 'cache-control': 'no-cache' } });
      return { ok: response.ok, text: await response.text() };
    } catch {
      return { ok: false, text: '' };
    }
  };
  /** Que el comando termine bien no dice qué quedó funcionando: eso lo responde la propia aplicación. */
  async function arrived(commit: string): Promise<string | null> {
    const deadline = Date.now() + waitSeconds * 1000;
    for (;;) {
      const right = version === null || (await read(version)).text.includes(commit.slice(0, 7));
      const open = (await read(url)).ok;
      if (right && open) return null;
      if (Date.now() + every > deadline) return open ? `${url} abre, pero ${version ?? ''} no muestra la versión ${commit.slice(0, 7)} después de ${waitSeconds} segundos` : `${url} no abre después de ${waitSeconds} segundos`;
      await pause(every);
    }
  }
  const perform = async (command: string | null, commit: string): Promise<string | null> => {
    const result = command === null ? null : await commands.run(command.replaceAll('{commit}', commit), repo);
    return result === null || result.ok ? arrived(commit) : `El comando falló:\n${trimOutput(result.output)}`;
  };
  return {
    publish: (commit) => perform(run, commit),
    rollback: (commit) => (rollback === null ? Promise.resolve('Este proyecto no tiene un comando para volver atrás. Hazlo desde el servicio donde publicas') : perform(rollback, commit)),
  };
}
