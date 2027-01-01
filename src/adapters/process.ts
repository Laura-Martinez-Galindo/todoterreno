import { type ChildProcess, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

interface ProcessOptions {
  readonly cwd: string;
  readonly input?: string;
  readonly shell?: boolean;
  readonly timeoutMs?: number;
  readonly env?: NodeJS.ProcessEnv;
}

export interface ProcessResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

// Con esta variable, un `node --test` hijo sale con código 0 aunque sus pruebas fallen.
export const ENV = { ...process.env };
delete ENV.NODE_TEST_CONTEXT;

/** Lo que un programa necesita para arrancar. Los controles ejecutan código escrito por agentes, así que no reciben nada más. */
const BASIC = /^(path|pathext|home|user|username|logname|shell|lang|lc_.*|term|tz|tmp|temp|tmpdir|ci|os|system(root|drive)|windir|comspec|appdata|localappdata|userprofile|home(drive|path)|program(files|data|w6432).*|commonprogram.*|public|number_of_processors|processor_.*|https?_proxy|no_proxy|node_extra_ca_certs|ssl_cert_(file|dir)|java_home|android_(home|sdk_root|avd_home)|go(path|root|cache|modcache)|cargo_home|rustup_home|dotnet_root.*|nuget_packages|(m2|maven|gradle)_home|gradle_user_home|pub_cache|flutter_root|gem_(home|path)|composer_home|pnpm_home|nvm_.*|playwright_browsers_path|xdg_.*|display|xauthority|wayland_display)$/i;

/** Varias herramientas dejan un programa abierto para ir más rápido. Aquí estorba: ocupa memoria y bloquea la copia que se va a borrar. */
const NO_LEFTOVERS = { GRADLE_OPTS: '-Dorg.gradle.daemon=false', MSBUILDDISABLENODEREUSE: '1', UseSharedCompilation: 'false', DOTNET_CLI_TELEMETRY_OPTOUT: '1' };

export const cleanEnv = (extra: readonly string[], all: NodeJS.ProcessEnv = ENV): NodeJS.ProcessEnv => ({
  ...NO_LEFTOVERS, ...Object.fromEntries(Object.entries(all).filter(([name]) => BASIC.test(name) || extra.includes(name))),
});

const LEFTOVER_MS = 3000;
const GROUPS = process.platform !== 'win32';

/** Un comando suele abrir otros procesos: se cierra el árbol completo. */
export async function killTree(child: ChildProcess): Promise<void> {
  if (child.pid === undefined) return;
  const closed = child.exitCode === null && child.signalCode === null ? new Promise<void>((resolve) => child.once('close', () => { resolve(); })) : Promise.resolve();
  if (GROUPS) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // El grupo ya terminó.
    }
  } else await execute('taskkill', ['/pid', String(child.pid), '/T', '/F'], { cwd: tmpdir() });
  await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
}

export function execute(command: string, args: readonly string[], options: ProcessOptions): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? ENV,
      shell: options.shell ?? false,
      // En Linux y Mac, un grupo propio permite cerrar también lo que el comando abra.
      detached: GROUPS,
      windowsHide: true,
    });
    const timer = options.timeoutMs === undefined ? undefined : setTimeout(() => void killTree(child), options.timeoutMs);
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    // El proceso puede terminar sin leer su entrada; el código de salida ya cuenta el fallo.
    child.stdin.on('error', () => undefined);
    const finish = (code: number | null): void => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') });
    };
    child.on('close', finish);
    // Lo que dejó abierto puede seguir usando su salida: ya terminó, así que no se espera más.
    child.on('exit', (code) => setTimeout(() => {
      if (child.stdout.closed && child.stderr.closed) return;
      if (GROUPS) void killTree(child);
      child.stdout.destroy();
      child.stderr.destroy();
      finish(code);
    }, LEFTOVER_MS).unref());
    child.stdin.end(options.input ?? '');
  });
}
