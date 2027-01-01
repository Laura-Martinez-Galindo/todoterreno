import { spawn } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { type AddressInfo, createServer } from 'node:net';
import { join } from 'node:path';
import type { Config } from '../core/config.ts';
import { trimOutput } from '../core/prompt.ts';
import type { OpenApp } from '../workflow/open-app.ts';
import { callFor, requireContainer } from './container.ts';
import { cleanEnv, killTree } from './process.ts';

export type Contained = Pick<Config, 'isolation' | 'env'>;
const answers = (url: string): Promise<boolean> => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => { resolve(port); });
    });
  });

interface Launch {
  readonly start: string;
  /** La aplicación está lista cuando esta dirección responde. */
  readonly url: string;
  readonly waitSeconds: number;
}

/** Abre un programa y espera a que responda. */
export async function launch({ start, url, waitSeconds }: Launch, cwd: string, contained: Contained, extra: NodeJS.ProcessEnv = {}): Promise<{ stop: () => Promise<void> } | { problem: string }> {
  // Si algo ya responde ahí, QA revisaría otra aplicación y no este cambio.
  if (await answers(url)) throw new Error(`Ya hay algo abierto en ${url}. Ciérralo y vuelve a intentarlo.`);
  let log = '';
  const call = await callFor(start, contained.isolation, { cwd, env: { ...cleanEnv(contained.env), ...extra }, named: contained.env, network: true, port: Number(new URL(url).port) });
  const child = spawn(call.file, call.args, { cwd, env: call.env, shell: call.shell, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const collect = (chunk: Buffer): void => { log = (log + chunk.toString('utf8')).slice(-20_000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (error) => { log += error.message; });
  const stop = async (): Promise<void> => {
    await killTree(child);
    await call.stop();
  };
  const deadline = Date.now() + waitSeconds * 1000;
  while (!(await answers(url))) {
    if (Date.now() > deadline || child.exitCode !== null) {
      await stop();
      await requireContainer(contained.isolation);
      return { problem: `«${start}» no abrió ${url} en ${waitSeconds} segundos o se cerró antes.\n${trimOutput(log)}` };
    }
    await pause(300);
  }
  return { stop };
}

/** Las capturas que dejó una sesión, y cómo guardar las que se citan. */
export const evidenceIn = (output: string, target: string): Pick<OpenApp, 'screenshots' | 'keep'> => ({
  screenshots: async () => (await readdir(output)).filter((name) => /\.(png|jpe?g|txt)$/i.test(name)),
  async keep(name, files) {
    const folder = join(target, name);
    await mkdir(folder, { recursive: true });
    for (const file of new Set(files)) await copyFile(join(output, file), join(folder, file));
  },
});

/** Lo que solo se puede medir en una página. */
export const unmeasured: Pick<OpenApp, 'measure' | 'wander'> = { measure: () => Promise.resolve({ look: null, tooWide: null }), wander: () => Promise.resolve([]) };
