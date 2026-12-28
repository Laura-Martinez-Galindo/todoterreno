import { spawn } from 'node:child_process';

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

export function execute(command: string, args: readonly string[], options: ProcessOptions): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: ENV,
      shell: options.shell ?? false,
      timeout: options.timeoutMs,
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', reject);
    // El proceso puede terminar sin leer su entrada; el código de salida ya cuenta el fallo.
    child.stdin.on('error', () => undefined);
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
    });
    child.stdin.end(options.input ?? '');
  });
}
