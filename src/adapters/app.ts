import { type ChildProcess, spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AppConfig } from '../core/config.ts';
import { trimOutput } from '../core/prompt.ts';
import type { Browser, OpenApp } from '../workflow/ports.ts';
import { ENV, execute } from './process.ts';
import { allowOnly } from './proxy.ts';
import { writeJson } from './store.ts';

/** Solo lo que haría una persona. Fuera quedan ejecutar código en la página, subir archivos e instalar navegadores. */
const ACTIONS = [
  'navigate', 'navigate_back', 'snapshot', 'click', 'type', 'fill_form', 'press_key', 'select_option', 'hover', 'drag',
  'take_screenshot', 'resize', 'wait_for', 'handle_dialog', 'tabs', 'console_messages', 'network_requests',
];
const SERVER = 'navegador';
const cli = join(dirname(createRequire(import.meta.url).resolve('@playwright/mcp/package.json')), 'cli.js');

interface Session {
  readonly browser: Browser;
  readonly output: string;
  close(): Promise<void>;
}

/** Prepara un navegador vacío que solo llega a `hosts` y guarda las capturas en una carpeta temporal. */
export async function browserSession(browser: AppConfig['browser'], hosts: readonly string[]): Promise<Session> {
  const root = await mkdtemp(join(tmpdir(), 'factory-app-'));
  const output = join(root, 'capturas');
  await mkdir(output);
  const proxy = await allowOnly(hosts);
  const configFile = join(root, 'mcp.json');
  const args = [
    cli, '--browser', browser, '--headless', '--isolated', '--block-service-workers', '--codegen', 'none', '--output-dir', output,
    // Sin `<-loopback>`, el navegador llegaría a otros programas de este computador sin pasar por el filtro.
    '--proxy-server', proxy.url, '--proxy-bypass', '<-loopback>',
  ];
  await writeJson(configFile, { mcpServers: { [SERVER]: { command: process.execPath, args } } });
  return {
    browser: { configFile, tools: ACTIONS.map((action) => `mcp__${SERVER}__browser_${action}`) },
    output,
    async close() {
      await proxy.close();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

const answers = (url: string): Promise<boolean> => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `start` suele abrir otros procesos: se cierra el árbol completo. */
async function stop(child: ChildProcess): Promise<void> {
  if (child.pid === undefined) return;
  const closed = child.exitCode === null && child.signalCode === null ? new Promise<void>((resolve) => child.once('close', () => { resolve(); })) : Promise.resolve();
  if (process.platform === 'win32') await execute('taskkill', ['/pid', String(child.pid), '/T', '/F'], { cwd: tmpdir() });
  else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // El grupo ya terminó.
    }
  }
  await Promise.race([closed, pause(5000)]);
}

export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => { resolve(port); });
    });
  });

export async function openApp(app: AppConfig, cwd: string, evidence: string): Promise<OpenApp | { problem: string }> {
  // Si algo ya responde ahí, QA revisaría otra aplicación y no este cambio.
  if (await answers(app.url)) throw new Error(`Ya hay algo abierto en ${app.url}. Ciérralo y vuelve a intentarlo.`);
  let log = '';
  const child = spawn(app.start, { cwd, env: ENV, shell: true, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const collect = (chunk: Buffer): void => { log = (log + chunk.toString('utf8')).slice(-20_000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (error) => { log += error.message; });
  const deadline = Date.now() + app.waitSeconds * 1000;
  while (!(await answers(app.url))) {
    if (Date.now() > deadline || child.exitCode !== null) {
      await stop(child);
      return { problem: `«${app.start}» no abrió ${app.url} en ${app.waitSeconds} segundos o se cerró antes.\n${trimOutput(log)}` };
    }
    await pause(300);
  }
  const session = await browserSession(app.browser, [new URL(app.url).host, ...app.allowedHosts]);
  return {
    url: app.url,
    browser: session.browser,
    screenshots: async () => (await readdir(session.output)).filter((name) => /\.(png|jpe?g)$/i.test(name)),
    async keep(name, files) {
      const target = join(evidence, name);
      await mkdir(target, { recursive: true });
      for (const file of new Set(files)) await copyFile(join(session.output, file), join(target, file));
    },
    async close() {
      await stop(child);
      await session.close();
    },
  };
}
