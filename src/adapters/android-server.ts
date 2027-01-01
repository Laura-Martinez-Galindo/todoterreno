import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { type Item, itemsOf, ownCrashes, screenText, typed } from '../core/android-screen.ts';
import { shellOn } from './android-sdk.ts';
import { picture, serve, words } from './mcp-server.ts';

/**
 * Herramientas para usar una aplicación de Android como lo haría una persona.
 * Es un programa aparte que Claude Code abre con: adb, emulador, paquete, carpeta de capturas y puerto del servidor de la aplicación.
 */
const [adb = '', serial = '', app = '', evidence = '', port = ''] = process.argv.slice(2);
if (!/^emulator-\d+$/.test(serial)) throw new Error('Solo se usa un emulador, nunca un celular');
const phone = { adb, serial };
const shell = (...args: string[]): Promise<string> => shellOn(phone, 'shell', ...args);
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const PATIENCE_MS = 30_000;
const SCREEN = '/data/local/tmp/pantalla.xml';
let items: Item[] = [];
let count = 0;

/** La pantalla en XML, o lo que dijo Android si no pudo leerla. */
async function dump(): Promise<string> {
  const said = await shell('uiautomator', 'dump', SCREEN).catch(String);
  return said.includes('dumped to') ? shell('cat', SCREEN) : said;
}
/** La pantalla puede estar moviéndose, o la aplicación apenas abriendo: se insiste un rato. */
async function readable(): Promise<{ xml: string } | { reason: string }> {
  const deadline = Date.now() + PATIENCE_MS;
  let said = '';
  while (Date.now() < deadline) {
    await pause(700);
    said = await dump();
    if (said.includes('<hierarchy')) return { xml: said };
  }
  return { reason: said.trim().slice(0, 300) || 'Android no contestó' };
}
async function look(): Promise<string> {
  const screen = await readable();
  if ('reason' in screen) return `No se pudo leer la pantalla: algo se mueve sin parar o la aplicación no responde. Toma una captura. (${screen.reason})`;
  const { xml } = screen;
  items = itemsOf(xml);
  const density = Number(/(\d+)\s*$/.exec(await shell('wm', 'density'))?.[1] ?? 160);
  const front = /package="([^"]+)"/.exec(xml)?.[1] ?? '';
  return `${front === app ? '' : `Ahora se ve otra cosa (${front}), no la aplicación.\n`}${screenText(items, density)}`;
}
const then = async (done: Promise<unknown>) => { await done; return [words(await look())]; };

const place = z.strictObject({ elemento: z.int().min(1).describe('Número de la lista que devuelve `ver`'), mantener: z.boolean().default(false) });
function spot(number: number): Item {
  const item = items[number - 1];
  if (item === undefined) throw new Error(`No hay un elemento ${number}. Usa \`ver\` otra vez`);
  return item;
}
async function tap(input: unknown): Promise<void> {
  const { elemento, mantener } = place.parse(input);
  const { x, y } = spot(elemento);
  await (mantener ? shell('input', 'swipe', `${x}`, `${y}`, `${x}`, `${y}`, '900') : shell('input', 'tap', `${x}`, `${y}`));
}
const writing = z.strictObject({ texto: z.string().max(500), borrar: z.boolean().default(false).describe('Borra antes lo que había') });
async function write(input: unknown): Promise<void> {
  const { texto, borrar } = writing.parse(input);
  const safe = typed(texto);
  if (safe === null) throw new Error('El emulador no puede escribir tildes, eñes ni emojis. Prueba lo demás y di en tu informe que eso no se comprobó');
  if (borrar) await shell('input', 'keyevent', 'KEYCODE_MOVE_END', ...Array.from({ length: 120 }, () => 'KEYCODE_DEL'));
  if (texto !== '') await shell('input', 'text', safe);
}
const KEYS = { atras: 'KEYCODE_BACK', inicio: 'KEYCODE_HOME', entrar: 'KEYCODE_ENTER', siguiente: 'KEYCODE_TAB' } as const;
const key = z.strictObject({ tecla: z.enum(['atras', 'inicio', 'entrar', 'siguiente']) });
const SWIPES = { arriba: [0.5, 0.75, 0.5, 0.25], abajo: [0.5, 0.25, 0.5, 0.75], izquierda: [0.85, 0.5, 0.15, 0.5], derecha: [0.15, 0.5, 0.85, 0.5] } as const;
const swipe = z.strictObject({ hacia: z.enum(['arriba', 'abajo', 'izquierda', 'derecha']).describe('Hacia dónde se mueve el dedo') });
async function slide(input: unknown): Promise<void> {
  const [, width = '0', height = '0'] = /(\d+)x(\d+)\s*$/.exec(await shell('wm', 'size')) ?? [];
  const points = SWIPES[swipe.parse(input).hacia].map((part, index) => String(Math.round(part * Number(index % 2 === 0 ? width : height))));
  await shell('input', 'swipe', ...points, '300');
}
const open = (): Promise<string> => shell('monkey', '-p', app, '-c', 'android.intent.category.LAUNCHER', '1');
const again = z.strictObject({ borrarDatos: z.boolean().default(false).describe('Como recién instalada') });
async function reopen(input: unknown): Promise<void> {
  await (again.parse(input).borrarDatos ? shell('pm', 'clear', app) : shell('am', 'force-stop', app));
  await open();
  await pause(1500);
}
const conditions = z.strictObject({
  internet: z.boolean().optional(),
  horizontal: z.boolean().optional(),
  letra: z.number().min(0.85).max(2).optional().describe('1 es normal y 2 es la más grande'),
  oscuro: z.boolean().optional(),
});
async function network(on: boolean): Promise<void> {
  await shell('cmd', 'connectivity', 'airplane-mode', on ? 'disable' : 'enable');
  // El camino al servidor de este computador no pasa por esa red: también se corta.
  if (port !== '') await shellOn(phone, 'reverse', ...(on ? [`tcp:${port}`, `tcp:${port}`] : ['--remove', `tcp:${port}`]));
}
async function change(input: unknown): Promise<void> {
  const { internet, horizontal, letra, oscuro } = conditions.parse(input);
  if (internet !== undefined) await network(internet);
  if (horizontal !== undefined) {
    await shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
    await shell('settings', 'put', 'system', 'user_rotation', horizontal ? '1' : '0');
  }
  if (letra !== undefined) await shell('settings', 'put', 'system', 'font_scale', String(letra));
  if (oscuro !== undefined) await shell('cmd', 'uimode', 'night', oscuro ? 'yes' : 'no');
  await pause(1500);
}
async function capture(): Promise<readonly [string, Buffer]> {
  const name = `celular-${++count}.png`;
  await shell('screencap', '-p', '/data/local/tmp/captura.png');
  await shellOn(phone, 'pull', '/data/local/tmp/captura.png', join(evidence, name));
  return [name, await readFile(join(evidence, name))];
}
const nothing = z.strictObject({});

await serve('celular', [
  { name: 'ver', description: 'Dice qué se ve en la pantalla y numera cada cosa.', input: nothing, run: () => then(Promise.resolve()) },
  { name: 'tocar', description: 'Toca un elemento de la última lista y devuelve la pantalla nueva.', input: place, run: (input) => then(tap(input)) },
  { name: 'escribir', description: 'Escribe donde está el cursor. Toca antes el campo.', input: writing, run: (input) => then(write(input)) },
  { name: 'tecla', description: 'Oprime una tecla del celular. `atras` también cierra el teclado.', input: key, run: (input) => then(shell('input', 'keyevent', KEYS[key.parse(input).tecla])) },
  { name: 'deslizar', description: 'Mueve el dedo por la pantalla.', input: swipe, run: (input) => then(slide(input)) },
  { name: 'reabrir', description: 'Cierra la aplicación del todo y la abre otra vez.', input: again, run: (input) => then(reopen(input)) },
  { name: 'condiciones', description: 'Quita o devuelve internet, gira el celular, agranda la letra o pone el modo oscuro.', input: conditions, run: (input) => then(change(input)) },
  { name: 'captura', description: 'Guarda una imagen de la pantalla como evidencia y la muestra.', input: nothing, run: async () => { const [name, png] = await capture(); return [words(`Evidencia: ${name}`), picture(png)]; } },
  { name: 'cierres', description: 'Dice si la aplicación se cerró sola y por qué.', input: nothing, run: async () => [words(ownCrashes(await shellOn(phone, 'logcat', '-d', '-b', 'crash'), app).slice(-6000) || 'No se cerró sola')] },
]);
