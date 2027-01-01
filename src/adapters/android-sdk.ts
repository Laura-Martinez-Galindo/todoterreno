import { type ChildProcess, spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ENV, execute, killTree } from './process.ts';

const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
const program = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);

/** Donde Android Studio lo deja en cada sistema. */
async function sdkFolder(): Promise<string> {
  const places = [ENV['ANDROID_HOME'], ENV['ANDROID_SDK_ROOT'], join(ENV['LOCALAPPDATA'] ?? homedir(), 'Android', 'Sdk'), join(homedir(), 'Android', 'Sdk'), join(homedir(), 'Library', 'Android', 'sdk')];
  for (const place of places) if (place !== undefined && (await exists(join(place, 'platform-tools', program('adb'))))) return place;
  throw new Error('No encontré Android en este computador. Instala Android Studio y crea un emulador desde «Device Manager».');
}

export interface Phone {
  readonly adb: string;
  readonly sdk: string;
  readonly serial: string;
  close(): Promise<void>;
}

/** Puerto propio: así nunca se confunde con un emulador que la persona tenga abierto, ni con un celular conectado. */
const PORTS = [5580, 5578, 5576];
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const shellOn = async ({ adb, serial }: Pick<Phone, 'adb' | 'serial'>, ...args: readonly string[]): Promise<string> => {
  const { code, stdout, stderr } = await execute(adb, ['-s', serial, ...args], { cwd: homedir(), timeoutMs: 180_000 });
  if (code !== 0) throw new Error(`adb ${args.slice(0, 3).join(' ')}: ${(stderr || stdout).trim()}`);
  return stdout;
};

async function chosenDevice(emulator: string, wanted: string | null): Promise<string> {
  const { stdout } = await execute(emulator, ['-list-avds'], { cwd: homedir() });
  const names = stdout.split(/\r?\n/).filter((line) => /^[\w.-]+$/.test(line));
  const found = wanted === null ? names[0] : names.find((name) => name === wanted);
  if (found === undefined) throw new Error(wanted === null ? 'No hay ningún emulador creado. Crea uno en Android Studio, desde «Device Manager».' : `No existe el emulador ${wanted}. Los que hay: ${names.join(', ') || 'ninguno'}`);
  return found;
}

async function booted(phone: Pick<Phone, 'adb' | 'serial'>, child: ChildProcess, deadline: number, log: () => string): Promise<void> {
  while (!(await shellOn(phone, 'shell', 'getprop', 'sys.boot_completed').then((answer) => answer.trim() === '1', () => false))) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`El emulador de Android no abrió.\n${log().slice(-2000)}`);
    await pause(1500);
  }
}

const toolsIn = (sdk: string) => ({ adb: join(sdk, 'platform-tools', program('adb')), emulator: join(sdk, 'emulator', program('emulator')) });
/** Falla y dice qué instalar si aquí no hay un emulador. */
export const requirePhone = async (wanted: string | null): Promise<string> => chosenDevice(toolsIn(await sdkFolder()).emulator, wanted);

/** Abre un emulador sin ventana y de solo lectura: lo que pase ahí se borra al cerrarlo. */
export async function openPhone(wanted: string | null, waitSeconds: number): Promise<Phone> {
  const sdk = await sdkFolder();
  const { adb, emulator } = toolsIn(sdk);
  const device = await chosenDevice(emulator, wanted);
  const { stdout: open } = await execute(adb, ['devices'], { cwd: homedir() });
  const port = PORTS.find((number) => !open.includes(`emulator-${number}`));
  if (port === undefined) throw new Error('Hay tres emuladores de la fábrica abiertos. Ciérralos y vuelve a intentarlo.');
  const phone = { adb, sdk, serial: `emulator-${port}` };
  let log = '';
  // Sin ventana, el dibujo por la tarjeta de video cierra el emulador con aplicaciones de Flutter: se dibuja con el procesador.
  const child = spawn(emulator, ['-avd', device, '-port', String(port), '-read-only', '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot-save', '-gpu', 'swiftshader_indirect'], { cwd: join(sdk, 'emulator'), env: ENV, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const collect = (chunk: Buffer): void => { log = (log + chunk.toString('utf8')).slice(-20_000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', (error) => { log += error.message; });
  let closing = false;
  child.on('exit', (code, signal) => { if (!closing) console.error(`El emulador de Android se cerró solo (${code ?? signal}).\n${log.slice(-3000)}`); });
  const close = async (): Promise<void> => {
    closing = true;
    await shellOn(phone, 'emu', 'kill').catch(() => '');
    for (let count = 0; count < 20 && child.exitCode === null; count++) await pause(500);
    await killTree(child);
  };
  try {
    await booted(phone, child, Date.now() + waitSeconds * 1000, () => log);
    // Sin animaciones, la pantalla se puede leer apenas cambia.
    for (const name of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) await shellOn(phone, 'shell', 'settings', 'put', 'global', name, '0');
    return { ...phone, close };
  } catch (error) {
    await close();
    throw error;
  }
}
