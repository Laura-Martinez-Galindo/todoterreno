import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { WebApp } from '../core/apps.ts';
import type { Browser, OpenApp } from '../workflow/open-app.ts';
import { writeJson } from './files.ts';
import { type Contained, evidenceIn, launch } from './launch.ts';
import { measureApp } from './phone.ts';
import { allowOnly } from './proxy.ts';
import { wander } from './wander.ts';

/** Solo lo que haría una persona. Fuera quedan ejecutar código en la página, subir archivos e instalar navegadores. */
export const ACTIONS = [
  'navigate', 'navigate_back', 'snapshot', 'click', 'type', 'fill_form', 'press_key', 'select_option', 'hover', 'drag',
  'take_screenshot', 'resize', 'wait_for', 'handle_dialog', 'tabs', 'console_messages', 'network_requests',
];
export const SERVER = 'navegador';
const REQUESTS = 'peticiones';
export const cli = join(dirname(createRequire(import.meta.url).resolve('@playwright/mcp/package.json')), 'cli.js');

interface Session {
  readonly browser: Browser;
  /** El mismo navegador y, además, peticiones directas a la aplicación. Solo para el equipo rojo. */
  readonly attacker: Browser;
  readonly output: string;
  close(): Promise<void>;
}

/** Prepara un navegador vacío que solo llega a `hosts`, con la aplicación de primera, y guarda las capturas en una carpeta temporal. */
export async function browserSession(browser: WebApp['browser'], hosts: readonly string[]): Promise<Session> {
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

/** Una página, en un navegador vacío que solo llega a ella. */
export async function openApp(app: WebApp, cwd: string, evidence: string, contained: Contained = { isolation: null, env: [] }): Promise<OpenApp | { problem: string }> {
  const running = await launch(app, cwd, contained);
  if ('problem' in running) return running;
  const hosts = [new URL(app.url).host, ...app.allowedHosts];
  const session = await browserSession(app.browser, hosts);
  return {
    url: app.url,
    browser: session.browser,
    attacker: session.attacker,
    // Es una ayuda para QA: si la medición falla, la revisión sigue y se dice.
    measure: () => measureApp(app.url, app.browser, hosts).catch(() => ({ look: null, tooWide: 'No se pudo medir si la primera pantalla cabe en un celular' })),
    wander: (seed) => wander(app.url, app.browser, hosts, seed),
    ...evidenceIn(session.output, evidence),
    async close() {
      await running.stop();
      await session.close();
    },
  };
}
