import { z } from 'zod';
import { askedSchema } from './corrections.ts';
import { file, text } from './fields.ts';
import { laterSchema } from './inbox.ts';

/** Lo único que escribe el encargado de publicación. Nadie más puede tocar `.github`. */
export const PIPELINE_PATHS = ['.github/workflows/**', 'docs/publicacion.md'];
/** Nombre con que la persona aprueba la publicación automática y con que se guarda su rama. */
export const PIPELINE = 'PUBLICACION';

export const releaseConfigSchema = z.strictObject({
  remote: z.string().regex(/^[\w.-]+$/).default('origin'),
  branch: z.string().regex(/^[\w./-]+$/).default('main'),
  /** Cómo llega a los usuarios. null: la fábrica solo abre pull requests. */
  production: z.strictObject({
    /** Comando que publica `{commit}`. null si el servicio publica solo al recibir la rama principal. */
    run: z.string().min(1).nullable(),
    url: z.string().regex(/^https:\/\//, 'debe empezar con https://'),
    /** Dirección que responde con el commit publicado. Sin ella no se puede saber qué versión quedó. */
    version: z.string().regex(/^https:\/\//, 'debe empezar con https://').nullable(),
    waitSeconds: z.int().min(5).max(3600).default(600),
    /** Comando que restaura `{commit}`. */
    rollback: z.string().min(1).nullable(),
  }).nullable().default(null),
});
export type ReleaseConfig = z.infer<typeof releaseConfigSchema>;

export const pipelineDraftSchema = z.strictObject({
  summary: text(800),
  /** Claves que debe guardar la persona, y dónde. Nunca su valor. */
  secrets: z.array(z.strictObject({ name: z.string().regex(/^[A-Z][A-Z0-9_]*$/), where: text(200), why: text(200) })).max(10),
  /** Lo que solo puede hacer la persona, en orden. */
  person: z.array(text(300)).max(8),
  /** Cómo se vuelve atrás y qué no se recupera. */
  rollback: text(500),
  files: z.array(file).min(1).max(6),
  later: laterSchema,
});
export const pipelineSchema = pipelineDraftSchema.extend({
  commit: z.string(),
  /** Acciones de otras empresas o personas que corren con el código. */
  thirdParty: z.array(z.string()),
  correction: z.string().nullable(),
  asked: askedSchema,
});
export type Pipeline = z.infer<typeof pipelineSchema>;

export const releaseSchema = z.strictObject({
  id: z.string().regex(/^R\d{3,}$/),
  commit: z.string(),
  tickets: z.array(z.string()),
  at: z.string(),
  status: z.enum(['live', 'failed', 'skipped', 'reverted']),
  detail: z.string(),
});
export type Release = z.infer<typeof releaseSchema>;

const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/;
const isLocal = (uses: string): boolean => uses.startsWith('./');
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Un texto que escribe cualquiera, puesto dentro de un comando, se ejecuta. */
const INJECTION = /\$\{\{[^}]*github\.(event\.(issue|pull_request|comment|review|head_commit|commits)[^}]*\.(title|body|message|name|email|ref|label)|head_ref)/;

interface Step { readonly uses?: unknown; readonly run?: unknown }
const jobsOf = (workflow: Record<string, unknown>): [string, Record<string, unknown>][] => (isObject(workflow['jobs']) ? Object.entries(workflow['jobs']).filter((entry): entry is [string, Record<string, unknown>] => isObject(entry[1])) : []);
const stepsOf = (workflow: Record<string, unknown>): Step[] => jobsOf(workflow).flatMap(([, { steps }]) => (Array.isArray(steps) ? steps.filter(isObject) : []));

/** Acciones externas que usa, sin repetir. */
export const actionsOf = (workflow: unknown): string[] =>
  isObject(workflow) ? [...new Set([...stepsOf(workflow), ...jobsOf(workflow).map(([, job]) => job as Step)].flatMap(({ uses }) => (typeof uses === 'string' && !isLocal(uses) ? [uses] : [])))] : [];

const triggers = ({ on }: Record<string, unknown>): string[] => (typeof on === 'string' ? [on] : Array.isArray(on) ? on.map(String) : isObject(on) ? Object.keys(on) : []);

/** Lo que un archivo de GitHub Actions no puede hacer. Cada regla corresponde a una forma conocida de robar claves o publicar sin permiso. */
export function workflowProblem(workflow: unknown, source: string): string | null {
  if (!isObject(workflow) || jobsOf(workflow).length === 0) return 'no tiene trabajos (`jobs`)';
  return triggerProblem(workflow, source) ?? stepProblem(workflow);
}

function triggerProblem(workflow: Record<string, unknown>, source: string): string | null {
  const on = triggers(workflow);
  if (on.includes('pull_request_target') || on.includes('workflow_run')) return 'usa `pull_request_target` o `workflow_run`: código sin revisar podría leer tus claves';
  if (!isObject(workflow['permissions'])) return 'no declara `permissions` arriba, con lo mínimo que necesita';
  return on.includes('pull_request') && /\bsecrets\.(?!GITHUB_TOKEN\b)/.test(source) ? 'da claves a un cambio que nadie ha aprobado. Las claves solo van en lo que corre después de unir' : null;
}

function stepProblem(workflow: Record<string, unknown>): string | null {
  if (stepsOf(workflow).some(({ run }) => typeof run === 'string' && INJECTION.test(run))) return 'mete en un comando un texto que cualquiera puede escribir. Pásalo por `env`';
  const loose = actionsOf(workflow).find((uses) => !PINNED.test(uses));
  const endless = jobsOf(workflow).find(([, job]) => !('timeout-minutes' in job) && !('uses' in job))?.[0];
  if (loose !== undefined) return `la acción ${loose} no está fijada a un commit`;
  return endless === undefined ? null : `el trabajo ${endless} no tiene \`timeout-minutes\``;
}

/** Los mismos controles que pasan en este computador deben correr en cada pull request. */
export function missingGates(workflows: readonly unknown[], commands: readonly string[]): string[] {
  const runs = workflows.filter(isObject).filter((workflow) => triggers(workflow).includes('pull_request')).flatMap(stepsOf).flatMap(({ run }) => (typeof run === 'string' ? [run] : []));
  return commands.filter((command) => !runs.some((run) => run.includes(command)));
}

/** `gh pr checks` ya resume cada control. Uno que falló pesa más que uno pendiente. */
export function checksState(checks: readonly { readonly name: string; readonly bucket: string }[]): { readonly state: 'none' | 'pending' | 'pass' | 'fail'; readonly names: string[] } {
  const named = (...buckets: string[]): string[] => checks.filter(({ bucket }) => buckets.includes(bucket)).map(({ name }) => name);
  if (checks.length === 0) return { state: 'none', names: [] };
  if (named('fail', 'cancel').length > 0) return { state: 'fail', names: named('fail', 'cancel') };
  return named('pending').length > 0 ? { state: 'pending', names: named('pending') } : { state: 'pass', names: [] };
}

/** La última versión que quedó funcionando. */
export const lastLive = (releases: readonly Release[]): Release | undefined => releases.findLast(({ status }) => status === 'live');

interface Commands {
  readonly setup: string | null;
  readonly gates: readonly { readonly run: string }[];
  readonly acceptance: { readonly run: string; readonly paths: readonly string[] };
  readonly lessons: { readonly run: string; readonly paths: readonly string[] };
}
/** GitHub corre en Linux, aunque la persona trabaje en Windows. */
const onLinux = (command: string): string =>
  command.replaceAll('.venv\\Scripts\\', '.venv/bin/').replace(/^python -m venv/, 'python3 -m venv').replaceAll('gradlew.bat', './gradlew').replaceAll('mvnw.cmd', './mvnw');
/** Estas herramientas fallan si la carpeta no tiene pruebas, y al comienzo no las tiene. */
const FAILS_EMPTY = /\b(pytest|go test|cargo test|flutter test|dart test|gradlew?)\b/;
const ifAny = ({ run, paths }: Commands['lessons']): string =>
  FAILS_EMPTY.test(run) ? `if [ -n "$(git ls-files ${paths.map((path) => `':(glob)${path}'`).join(' ')})" ]; then ${onLinux(run)}; fi` : run;

/** Todo lo que un cambio debe pasar en GitHub, en orden. */
export const projectCommands = ({ setup, gates, acceptance, lessons }: Commands): string[] => [...(setup === null ? [] : [setup]), ...gates.map(({ run }) => run)].map(onLinux).concat(ifAny(lessons), ifAny(acceptance));
