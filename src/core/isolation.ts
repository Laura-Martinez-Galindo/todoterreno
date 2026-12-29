/** Dónde queda el proyecto dentro del contenedor. */
const FOLDER = '/proyecto';
/** Puerto interno por el que sale la aplicación. */
const DOOR = 47_321;

export interface Container {
  readonly name: string;
  readonly image: string;
  /** Lo único de este computador que el contenedor ve. */
  readonly cwd: string;
  readonly command: string;
  /** Nombres de variables, nunca valores: `docker` los toma de su propio entorno. */
  readonly env: readonly string[];
  /** Instalar librerías y abrir la aplicación necesitan red. Los controles no. */
  readonly network: boolean;
  /** Usuario y grupo dueños de la carpeta. En Windows y Mac lo resuelve Docker. */
  readonly user: string | null;
  readonly port: number | null;
  /** Carpeta de este computador donde npm guarda lo que descarga, o null. Solo la ve quien instala. */
  readonly cache: string | null;
}

/**
 * Muchas aplicaciones solo escuchan dentro de su propia máquina, y el contenedor es otra.
 * Este puente recibe afuera y le pasa cada conexión.
 */
const door = (port: number): string =>
  `require("node:net").createServer((o)=>{const i=require("node:net").connect(${port},"localhost");o.pipe(i).pipe(o);const c=()=>{o.destroy();i.destroy()};o.on("error",c);i.on("error",c)}).listen(${DOOR},"0.0.0.0")`;

/** Argumentos de `docker` para correr código de los agentes sin acceso al resto del computador. */
export function containerArguments({ name, image, cwd, command, env, network, user, port, cache }: Container): string[] {
  return [
    'run', '--rm', '--init', '--name', name,
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '1024', '--memory', '4g', '--shm-size', '1g',
    ...(network ? [] : ['--network', 'none']),
    ...(user === null ? [] : ['--user', user]),
    ...(port === null ? [] : ['--publish', `127.0.0.1:${port}:${DOOR}`]),
    '--mount', `type=bind,source=${cwd},target=${FOLDER}`, '--workdir', FOLDER,
    ...(cache === null ? [] : ['--mount', `type=bind,source=${cache},target=/tmp/.npm`]),
    '--env', 'HOME=/tmp', '--env', 'CI=1',
    ...env.flatMap((item) => ['--env', item]),
    image, 'sh', '-c', port === null ? command : `node -e '${door(port)}' & ${command}`,
  ];
}

/** La imagen debe traer la misma versión de Playwright que el proyecto: cada versión usa su propio navegador. */
export function imageFor(playwright: string | null): string {
  const version = /\d+\.\d+\.\d+$/.exec(playwright ?? '')?.[0];
  return version === undefined ? 'node:22-bookworm' : `mcr.microsoft.com/playwright:v${version}-noble`;
}
