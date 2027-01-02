import { z } from 'zod';

const variables = z.record(z.string().regex(/^[A-Za-z_]\w*$/), z.string()).default({});

/** Una base de datos u otro programa que el proyecto necesita para correr. */
const serviceSchema = z.strictObject({
  /** Así lo encuentra el proyecto: un servicio llamado `db` se abre en `db:5432`. */
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  image: z.string().min(1),
  /** Datos de prueba, nunca claves de verdad: este archivo queda en Git. */
  variables,
  /** Comando que termina bien, dentro del servicio, cuando ya se puede usar. */
  ready: z.string().min(1),
  waitSeconds: z.int().min(1).max(300).default(60),
});
export type Service = z.infer<typeof serviceSchema>;

const dockerSchema = z.strictObject({
  image: z.string().min(1),
  /** Se abren vacíos para cada comando y se borran al terminar: una prueba no deja datos para la siguiente. */
  services: z.array(serviceSchema).max(6).default([]),
  /** Lo que los controles y la aplicación reciben aislados, como la dirección de la base de datos de prueba. */
  variables,
});
export type Docker = z.infer<typeof dockerSchema>;

/** Otra cuenta de este Windows, sin Docker y sin servicios propios. */
const windowsSchema = z.strictObject({
  windows: z.literal(true),
  variables,
  /** Programas de la carpeta de la persona que el proyecto necesita abrir. Se leen; no se pueden cambiar. */
  reads: z.array(z.string().regex(/^(~|[A-Za-z]:)[\\/]+[^\\/]/, 'Escribe la carpeta completa, como "~/programa"')).max(10).default([]),
});
/** `~` es la carpeta de la persona: así su nombre no queda en Git. */
export const fromHome = (path: string, home: string): string => path.replace(/^~/, () => home);
export const isolationSchema = z.union([dockerSchema, windowsSchema]);
type Isolation = z.infer<typeof isolationSchema>;

export const isWindows = (isolation: Isolation | null): isolation is z.infer<typeof windowsSchema> => isolation !== null && 'windows' in isolation;

/** Todo lo que hay que tener descargado. */
export const imagesOf = ({ image, services }: Docker): string[] => [...new Set([image, ...services.map((service) => service.image)])];
/** Con qué se aísla, para saber si lo que se comprobó sigue siendo cierto. */
export const meansOf = (isolation: Isolation | null): string[] => (isolation === null ? [] : isWindows(isolation) ? ['windows'] : imagesOf(isolation));

/** Quién lo abrió. Sirve para borrar lo que dejó una fábrica que se cerró de golpe. */
export const LABEL = 'todoterreno.proceso';

/** Un servicio solo ve su propia red: ni internet ni este computador. */
export const serviceArguments = ({ name, image, variables: values }: Service, id: string, network: string, process: number): string[] => [
  'run', '--detach', '--rm', '--name', id, '--label', `${LABEL}=${process}`,
  '--security-opt', 'no-new-privileges', '--pids-limit', '1024', '--memory', '2g',
  '--network', network, '--network-alias', name,
  ...Object.entries(values).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
  image,
];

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
  readonly variables: Readonly<Record<string, string>>;
  /** `none` no llega a nada; `bridge` sale a internet; las demás las crea el programa. */
  readonly networks: readonly string[];
  /** Usuario y grupo dueños de la carpeta. En Windows y Mac lo resuelve Docker. */
  readonly user: string | null;
  readonly port: number | null;
  /** Carpeta de este computador donde npm guarda lo que descarga, o null. Solo la ve quien instala. */
  readonly cache: string | null;
}

/**
 * Muchas aplicaciones solo escuchan dentro de su propia máquina, y el contenedor es otra.
 * Este puente recibe afuera y le pasa cada conexión. Cada imagen trae al menos uno de estos tres programas.
 */
const door = (port: number): string =>
  `if command -v node >/dev/null; then node -e '${withNode(port)}'; elif command -v perl >/dev/null; then perl -MIO::Socket::IP -MIO::Socket::INET -e '${withPerl(port)}'; else nc -lk -p ${DOOR} -e nc 127.0.0.1 ${port}; fi`;
const withNode = (port: number): string =>
  `require("node:net").createServer((o)=>{const i=require("node:net").connect(${port},"localhost");o.pipe(i).pipe(o);const c=()=>{o.destroy();i.destroy()};o.on("error",c);i.on("error",c)}).listen(${DOOR},"0.0.0.0")`;
const withPerl = (port: number): string =>
  `$SIG{CHLD}="IGNORE";$s=IO::Socket::INET->new(LocalAddr=>"0.0.0.0",LocalPort=>${DOOR},Listen=>99,ReuseAddr=>1);while($o=$s->accept){if(fork){close $o;next}$i=IO::Socket::IP->new(PeerHost=>"localhost",PeerPort=>${port}) or exit;($a,$z)=fork?($o,$i):($i,$o);while(sysread $a,$b,65536){syswrite $z,$b}shutdown $z,1;exit}`;

/** Argumentos de `docker` para correr código de los agentes sin acceso al resto del computador. */
export function containerArguments({ name, image, cwd, command, env, variables: values, networks, user, port, cache }: Container): string[] {
  return [
    'run', '--rm', '--init', '--name', name,
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '1024', '--memory', '4g', '--shm-size', '1g',
    ...networks.flatMap((network) => ['--network', network]),
    ...(user === null ? [] : ['--user', user]),
    ...(port === null ? [] : ['--publish', `127.0.0.1:${port}:${DOOR}`]),
    '--mount', `type=bind,source=${cwd},target=${FOLDER}`, '--workdir', FOLDER,
    ...(cache === null ? [] : ['--mount', `type=bind,source=${cache},target=/tmp/.npm`]),
    '--env', 'HOME=/tmp', '--env', 'CI=1',
    ...Object.entries(values).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
    ...env.flatMap((item) => ['--env', item]),
    image, 'sh', '-c', port === null ? command : `(${door(port)}) & ${command}`,
  ];
}

/** La imagen debe traer la misma versión de Playwright que el proyecto: cada versión usa su propio navegador. */
export function imageFor(playwright: string | null): string {
  const version = /\d+\.\d+\.\d+$/.exec(playwright ?? '')?.[0];
  return version === undefined ? 'node:22-bookworm' : `mcr.microsoft.com/playwright:v${version}-noble`;
}
