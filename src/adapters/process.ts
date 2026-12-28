import { type ChildProcess, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

interface ProcessOptions {
  readonly cwd: string;
  readonly input?: string;
  readonly shell?: boolean;
  readonly timeoutMs?: number;
}

export interface ProcessResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

// Con esta variable, un `node --test` hijo sale con código 0 aunque sus pruebas fallen.
export const ENV = { ...process.env };
delete ENV.NODE_TEST_CONTEXT;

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
      env: ENV,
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
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
    });
    child.stdin.end(options.input ?? '');
  });
}
