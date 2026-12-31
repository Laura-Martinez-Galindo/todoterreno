import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { LABEL, type Service, serviceArguments } from '../core/isolation.ts';
import { execute, type ProcessResult } from './process.ts';

interface Around {
  readonly networks: readonly string[];
  readonly close: () => Promise<void>;
}

const docker = (...args: readonly string[]): Promise<ProcessResult> => execute('docker', args, { cwd: tmpdir(), timeoutMs: 60_000 });
const quietly = (...args: readonly string[]): Promise<unknown> => docker(...args).catch(() => null);

async function must(...args: readonly string[]): Promise<void> {
  const { code, stderr } = await docker(...args);
  if (code !== 0) throw new Error(`Docker no pudo preparar los servicios del proyecto: ${stderr.trim()}`);
}

async function waitFor({ name, ready, waitSeconds }: Service, id: string): Promise<void> {
  const deadline = Date.now() + waitSeconds * 1000;
  while ((await docker('exec', id, 'sh', '-c', ready)).code !== 0) {
    if (Date.now() > deadline) {
      const { stdout, stderr } = await docker('logs', '--tail', '20', id);
      throw new Error(`El servicio «${name}» no estuvo listo en ${waitSeconds} segundos. No es un fallo del cambio: revisa \`isolation.services\`.\n${stdout}${stderr}`.trim());
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/**
 * Abre los servicios en una red propia, sin internet. La aplicación, además, necesita otra red
 * para poder abrirse desde este computador.
 */
export async function openServices(services: readonly Service[], app: boolean): Promise<Around> {
  if (services.length === 0) return { networks: [app ? 'bridge' : 'none'], close: () => Promise.resolve() };
  const id = `todoterreno-${randomUUID().slice(0, 8)}`;
  const [inside, door] = [`${id}-red`, `${id}-puerta`];
  const names = services.map(({ name }) => `${id}-${name}`);
  const label = `${LABEL}=${process.pid}`;
  const close = async (): Promise<void> => {
    await quietly('rm', '--force', '--volumes', ...names);
    await quietly('network', 'rm', '--force', inside, ...(app ? [door] : []));
  };
  try {
    await must('network', 'create', '--internal', '--label', label, inside);
    if (app) await must('network', 'create', '--label', label, door);
    for (const [index, service] of services.entries()) await must(...serviceArguments(service, names[index] ?? '', inside, process.pid));
    await Promise.all(services.map((service, index) => waitFor(service, names[index] ?? '')));
  } catch (error) {
    await close();
    throw error;
  }
  return { networks: app ? [door, inside] : [inside], close };
}

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: existe, pero es de otra persona.
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
};

/** Borra los servicios que dejó abiertos una fábrica que se cerró de golpe. No toca los de otra que siga trabajando ni nada que no sea suyo. */
export async function removeAbandoned(): Promise<void> {
  const list = async (...kind: readonly string[]): Promise<string[]> => {
    const { stdout } = await docker(...kind, '--filter', `label=${LABEL}`, '--format', `{{.ID}} {{.Label "${LABEL}"}}`);
    return stdout.split('\n').map((line) => line.trim().split(' ')).flatMap(([id = '', pid]) => (id === '' || isAlive(Number(pid)) ? [] : [id]));
  };
  const containers = await list('ps', '--all');
  if (containers.length > 0) await quietly('rm', '--force', '--volumes', ...containers);
  const networks = await list('network', 'ls');
  if (networks.length > 0) await quietly('network', 'rm', ...networks);
}
