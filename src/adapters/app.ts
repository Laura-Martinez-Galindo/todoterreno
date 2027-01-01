import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AppConfig, Config } from '../core/config.ts';
import { trimOutput } from '../core/prompt.ts';
import type { Browser, OpenApp } from '../workflow/open-app.ts';
import { callFor, requireContainer } from './container.ts';
import { measureApp } from './phone.ts';
import { wander } from './wander.ts';
import { cleanEnv, killTree } from './process.ts';
import { allowOnly } from './proxy.ts';
import { writeJson } from './files.ts';

/** Solo lo que haría una persona. Fuera quedan ejecutar código en la página, subir archivos e instalar navegadores. */
const ACTIONS = [
  'navigate', 'navigate_back', 'snapshot', 'click', 'type', 'fill_form', 'press_key', 'select_option', 'hover', 'drag',
  'take_screenshot', 'resize', 'wait_for', 'handle_dialog', 'tabs', 'console_messages', 'network_requests',
];
const SERVER = 'navegador';
const REQUESTS = 'peticiones';
const cli = join(dirname(createRequire(import.meta.url).resolve('@playwright/mcp/package.json')), 'cli.js');

interface Session {
  readonly browser: Browser;
  /** El mismo navegador y, además, peticiones directas a la aplicación. Solo para el equipo rojo. */
  readonly attacker: Browser;
  readonly output: string;
  close(): Promise<void>;
}

/** Prepara un navegador vacío que solo llega a `hosts`, con la aplicación de primera, y guarda las capturas en una carpeta temporal. */
export async function browserSession(browser: AppConfig['browser'], hosts: readonly string[]): Promise<Session> {
  const root = await mkdtemp(join(tmpdir(), 'factory-app-'));
  const output = join(root, 'capturas');
  await mkdir(output);
  const proxy = await allowOnly(hosts);
  const configFile = join(root, 'mcp.json');
  const attackerFile = join(root, 'mcp-rojo.json');
  const args = [
    cli, '--browser', browser, '--headless', '--isolated', '--block-service-workers', '--codegen', 'none', '--output-dir', output,
    // Sin `<-loopback>`, el navegador llegaría a otros programas de este computador sin pasar por el filtro.
    '--proxy-server', proxy.url, '--proxy-bypass', '<-loopback>',
  ];
  const mcpServers = { [SERVER]: { command: process.execPath, args } };
  await writeJson(configFile, { mcpServers });
  const requests = { command: process.execPath, args: [join(import.meta.dirname, 'request-server.ts'), `http://${hosts[0] ?? ''}`, output] };
  await writeJson(attackerFile, { mcpServers: { ...mcpServers, [REQUESTS]: requests } });
  const tools = ACTIONS.map((action) => `mcp__${SERVER}__browser_${action}`);
  return {
    browser: { configFile, tools },
    attacker: { configFile: attackerFile, tools: [...tools, `mcp__${REQUESTS}__enviar`] },
    output,
    async close() {
      await proxy.close();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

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

export async function openApp(app: AppConfig, cwd: string, evidence: string, contained: Pick<Config, 'isolation' | 'env'> = { isolation: null, env: [] }): Promise<OpenApp | { problem: string }> {
  // Si algo ya responde ahí, QA revisaría otra aplicación y no este cambio.
  if (await answers(app.url)) throw new Error(`Ya hay algo abierto en ${app.url}. Ciérralo y vuelve a intentarlo.`);
  let log = '';
  const call = await callFor(app.start, contained.isolation, { cwd, env: cleanEnv(contained.env), named: contained.env, network: true, port: Number(new URL(app.url).port) });
  const child = spawn(call.file, call.args, { cwd, env: call.env, shell: call.shell, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const collect = (chunk: Buffer): void => { log = (log + chunk.toString('utf8')).slice(-20_000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (error) => { log += error.message; });
  const stop = async (): Promise<void> => {
    await killTree(child);
    await call.stop();
  };
  const deadline = Date.now() + app.waitSeconds * 1000;
  while (!(await answers(app.url))) {
    if (Date.now() > deadline || child.exitCode !== null) {
      await stop();
      await requireContainer(contained.isolation);
      return { problem: `«${app.start}» no abrió ${app.url} en ${app.waitSeconds} segundos o se cerró antes.\n${trimOutput(log)}` };
    }
    await pause(300);
  }
  const hosts = [new URL(app.url).host, ...app.allowedHosts];
  const session = await browserSession(app.browser, hosts);
  return {
    url: app.url,
    browser: session.browser,
    attacker: session.attacker,
    // Es una ayuda para QA: si la medición falla, la revisión sigue y se dice.
    measure: () => measureApp(app.url, app.browser, hosts).catch(() => ({ look: null, tooWide: 'No se pudo medir si la primera pantalla cabe en un celular' })),
    wander: (seed) => wander(app.url, app.browser, hosts, seed),
    screenshots: async () => (await readdir(session.output)).filter((name) => /\.(png|jpe?g|txt)$/i.test(name)),
    async keep(name, files) {
      const target = join(evidence, name);
      await mkdir(target, { recursive: true });
      for (const file of new Set(files)) await copyFile(join(session.output, file), join(target, file));
    },
    async close() {
      await stop();
      await session.close();
    },
  };
}
