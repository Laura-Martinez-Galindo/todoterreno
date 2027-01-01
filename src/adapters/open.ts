import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AndroidApp, type AnyApp, addressOf, type ConsoleApp, type DesktopApp, isWeb } from '../core/apps.ts';
import { trimOutput } from '../core/prompt.ts';
import type { Stumble } from '../core/wander.ts';
import type { Browser, OpenApp } from '../workflow/open-app.ts';
import { openPhone, type Phone, shellOn } from './android-sdk.ts';
import { ACTIONS, cli, openApp, SERVER } from './app.ts';
import { projectCommands } from './commands.ts';
import { writeJson } from './files.ts';
import { git } from './git.ts';
import { type Contained, evidenceIn, launch, unmeasured } from './launch.ts';

interface Place { readonly cwd: string; readonly evidence: string; readonly contained: Contained }
type Opened = OpenApp | { problem: string };

/** Carpeta temporal con la configuración del servidor de herramientas y sus capturas. */
async function desk(name: string, tools: readonly string[], args: (output: string) => readonly string[]): Promise<{ readonly browser: Browser; readonly output: string; readonly remove: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'factory-app-'));
  const output = join(root, 'capturas');
  await mkdir(output);
  const configFile = join(root, 'mcp.json');
  await writeJson(configFile, { mcpServers: { [name]: { command: process.execPath, args: args(output) } } });
  return { browser: { configFile, tools: tools.map((tool) => `mcp__${name}__${tool}`) }, output, remove: () => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

const withServer = async (server: AndroidApp['server'], { cwd, contained }: Place): Promise<{ stop: () => Promise<void> } | { problem: string }> =>
  server === null ? { stop: () => Promise.resolve() } : launch(server, cwd, contained);

const PHONE_TOOLS = ['ver', 'tocar', 'escribir', 'tecla', 'deslizar', 'reabrir', 'condiciones', 'captura', 'cierres'];
const EVENTS = 400;

/** Android trae su propio programa de toques al azar. Con la misma semilla hace siempre lo mismo. */
async function shake(phone: Phone, name: string, seed: number): Promise<Stumble[]> {
  const output = await shellOn(phone, 'shell', `monkey -p ${name} -s ${seed} --throttle 80 --pct-syskeys 0 --pct-appswitch 0 -v ${EVENTS} 2>&1 || true`);
  const crash = /\/\/ CRASH: [^\n]*\n(?:\/\/ (?:Short|Long) Msg: ([^\n]*)\n)?/.exec(output);
  const frozen = output.includes('NOT RESPONDING');
  if (crash === null && !frozen) return [];
  const steps = output.split(/\r?\n/).filter((line) => /^:Sending (Touch|Trackball|Key)/.test(line)).slice(-4).map((line) => line.slice(9, 80));
  return [{ what: frozen ? 'La aplicación dejó de responder' : `La aplicación se cerró sola: ${crash?.[1] ?? 'sin motivo'}`, steps }];
}

/** Adentro del emulador, el servidor queda en la misma dirección que en este computador. */
const portOf = ({ server }: AndroidApp): string[] => (server === null ? [] : [new URL(server.url).port]);

async function install(app: AndroidApp, phone: Phone, { cwd }: Place): Promise<string | null> {
  try {
    await shellOn(phone, 'install', '-r', join(cwd, app.apk));
    for (const port of portOf(app)) await shellOn(phone, 'reverse', `tcp:${port}`, `tcp:${port}`);
    await shellOn(phone, 'shell', 'logcat', '-c');
    await shellOn(phone, 'shell', 'monkey', '-p', app.package, '-c', 'android.intent.category.LAUNCHER', '1');
    return null;
  } catch (error) {
    return `La aplicación no se pudo instalar o abrir en el emulador.\n${trimOutput(error instanceof Error ? error.message : String(error))}`;
  }
}

async function openAndroid(app: AndroidApp, place: Place): Promise<Opened> {
  const { cwd, evidence, contained } = place;
  const built = await projectCommands(contained, 30).run(app.build, cwd, { network: true });
  if (!built.ok) return { problem: `«${app.build}» no pudo crear la aplicación.\n${trimOutput(built.output)}` };
  const server = await withServer(app.server, place);
  if ('problem' in server) return server;
  const phone = await openPhone(app.device, app.waitSeconds).catch(async (error: unknown) => { await server.stop(); throw error; });
  const close = async (): Promise<void> => { await phone.close(); await server.stop(); };
  const problem = await install(app, phone, place);
  if (problem !== null) {
    await close();
    return { problem };
  }
  const { browser, output, remove } = await desk('celular', PHONE_TOOLS, (folder) => [join(import.meta.dirname, 'android-server.ts'), phone.adb, phone.serial, app.package, folder, ...portOf(app)]);
  return {
    url: addressOf(app), browser, attacker: browser, ...unmeasured, ...evidenceIn(output, evidence),
    wander: (seed) => shake(phone, app.package, seed),
    close: async () => { await close(); await remove(); },
  };
}

/** En una ventana no hay barra de direcciones: no se navega a otro sitio ni se abren pestañas. */
const WINDOW_ACTIONS = ACTIONS.filter((action) => action !== 'navigate' && action !== 'tabs');

async function openDesktop(app: DesktopApp, place: Place): Promise<Opened> {
  const server = await withServer(app.server, place);
  if ('problem' in server) return server;
  const url = `http://127.0.0.1:${app.port}/json/version`;
  // Así abre ese puerto una aplicación hecha con WebView2, como las de Tauri en Windows.
  const running = await launch({ start: app.start, url, waitSeconds: app.waitSeconds }, place.cwd, place.contained, { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${app.port}` });
  if ('problem' in running) {
    await server.stop();
    return running;
  }
  const { browser, output, remove } = await desk(SERVER, WINDOW_ACTIONS.map((action) => `browser_${action}`), (folder) => [cli, '--cdp-endpoint', `http://127.0.0.1:${app.port}`, '--codegen', 'none', '--output-dir', folder]);
  return { url: addressOf(app), browser, attacker: browser, ...unmeasured, ...evidenceIn(output, place.evidence), close: async () => { await running.stop(); await server.stop(); await remove(); } };
}

/** Lo que el programa deja escrito en la copia no es parte del cambio. */
async function restorer(cwd: string): Promise<() => Promise<void>> {
  const state = async (): Promise<string[]> => (await git(cwd, 'status', '--porcelain', '-z', '--untracked-files=all')).split('\0').filter((line) => line !== '');
  const before = new Set(await state());
  return async () => {
    const fresh = (await state()).filter((line) => !before.has(line));
    const made = fresh.filter((line) => line.startsWith('??')).map((line) => line.slice(3));
    const changed = fresh.filter((line) => line.startsWith(' ')).map((line) => line.slice(3));
    if (made.length > 0) await git(cwd, 'clean', '-fq', '--', ...made);
    if (changed.length > 0) await git(cwd, 'checkout', '--', ...changed);
  };
}

async function openConsole(app: ConsoleApp, { cwd, evidence, contained }: Place): Promise<Opened> {
  if (app.build !== null) {
    const built = await projectCommands(contained, 30).run(app.build, cwd, { network: true });
    if (!built.ok) return { problem: `«${app.build}» no pudo crear el programa.\n${trimOutput(built.output)}` };
  }
  const restore = await restorer(cwd);
  const plan = JSON.stringify({ run: app.run, cwd, seconds: app.waitSeconds, ...contained });
  const { browser, output, remove } = await desk('consola', ['correr'], (folder) => [join(import.meta.dirname, 'console-server.ts'), plan, folder]);
  return { url: addressOf(app), browser, attacker: browser, ...unmeasured, ...evidenceIn(output, evidence), close: async () => { await restore(); await remove(); } };
}

/** Abre la aplicación del proyecto, sea lo que sea, para que un agente la use. */
export function openAny(app: AnyApp, cwd: string, evidence: string, contained: Contained): Promise<Opened> {
  if (isWeb(app)) return openApp(app, cwd, evidence, contained);
  const place = { cwd, evidence, contained };
  if (app.kind === 'android') return openAndroid(app, place);
  return app.kind === 'escritorio' ? openDesktop(app, place) : openConsole(app, place);
}
