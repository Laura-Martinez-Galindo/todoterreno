import { homedir, tmpdir } from 'node:os';
import { z } from 'zod';
import { withoutFolders } from '../core/private.ts';
import { trimOutput } from '../core/prompt.ts';
import { checksState, type ReleaseConfig } from '../core/release.ts';
import type { Remote } from '../workflow/ports.ts';
import { git } from './git.ts';
import { execute, type ProcessResult } from './process.ts';

const runsSchema = z.object({
  check_runs: z.array(z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable(), details_url: z.string().nullable() })),
});
type CheckRun = z.infer<typeof runsSchema>['check_runs'][number];

const GOOD = ['success', 'neutral', 'skipped'];
const bucketOf = ({ status, conclusion }: CheckRun): string => (status !== 'completed' ? 'pending' : GOOD.includes(conclusion ?? '') ? 'pass' : 'fail');

const reason = ({ stdout, stderr }: ProcessResult): string => (stderr || stdout).trim().slice(0, 500);

/** Habla con GitHub con la sesión que la persona ya tiene en `gh` y en Git. Nunca ve ni guarda su clave. */
export function gitHub(repo: string, { remote, branch }: Pick<ReleaseConfig, 'remote' | 'branch'>, command = 'gh'): Remote {
  const gh = (args: readonly string[], input = ''): Promise<ProcessResult> =>
    execute(command, args, { cwd: repo, input, timeoutMs: 60_000 }).catch(() => {
      throw new Error('Falta GitHub CLI en este computador. Instálalo desde https://cli.github.com y entra con: gh auth login');
    });
  const must = async (args: readonly string[], input = ''): Promise<string> => {
    const result = await gh(args, input);
    if (result.code !== 0) throw new Error(`GitHub no aceptó el pedido: ${reason(result)}`);
    return result.stdout;
  };
  async function failedLog({ details_url: url, name }: CheckRun): Promise<string> {
    const job = /\/job\/(\d+)/.exec(url ?? '')?.[1];
    if (job === undefined) return `${name}: ${url ?? 'sin detalle'}`;
    const log = await gh(['run', 'view', '--job', job, '--log-failed']);
    return `${name}:\n${trimOutput(log.stdout, 3000)}`;
  }
  return {
    async requireCurrent(head) {
      await git(repo, 'fetch', '--quiet', remote, `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`);
      const contained = await execute('git', ['merge-base', '--is-ancestor', `refs/remotes/${remote}/${branch}`, head], { cwd: repo });
      if (contained.code !== 0) throw new Error(`GitHub tiene cambios que no están en este computador. Tráelos primero: git pull ${remote} ${branch}`);
    },
    async push(commit) {
      await git(repo, 'push', '--quiet', remote, `${commit}:refs/heads/${branch}`);
    },
    async openPull(id, commit, title, evidence) {
      const body = withoutFolders(evidence, [repo, tmpdir(), homedir()]);
      const head = `factory/${id}`;
      // Esa rama es de la fábrica: cada intento nuevo reemplaza al anterior.
      await git(repo, 'push', '--quiet', remote, `+${commit}:refs/heads/${head}`);
      const opened = await gh(['pr', 'create', '--head', head, '--base', branch, '--title', title, '--body-file', '-'], body);
      if (opened.code === 0) return opened.stdout.trim().split('\n').at(-1) ?? '';
      if (!/already exists/i.test(opened.stderr)) throw new Error(`No se pudo abrir el pull request: ${reason(opened)}`);
      await must(['pr', 'edit', head, '--title', title, '--body-file', '-'], body);
      return (await must(['pr', 'view', head, '--json', 'url', '--jq', '.url'])).trim();
    },
    async checks(commit) {
      const { check_runs: runs } = runsSchema.parse(JSON.parse(await must(['api', `repos/{owner}/{repo}/commits/${commit}/check-runs?per_page=100`])));
      const { state, names } = checksState(runs.map((run) => ({ name: run.name, bucket: bucketOf(run) })));
      if (state !== 'fail') return { state, detail: names.join(', ') };
      const failed = runs.filter((run) => bucketOf(run) === 'fail').slice(0, 3);
      return { state, detail: (await Promise.all(failed.map(failedLog))).join('\n\n') };
    },
    async pin(actions) {
      const pinned = await Promise.all(actions.map(async (action) => [action, await commitOf(action, repo)] as const));
      return new Map(pinned);
    },
  };
}

/** La etiqueta de una acción puede cambiar de contenido; su commit, no. */
async function commitOf(action: string, repo: string): Promise<string> {
  const [, name = '', path = '', ref = ''] = /^([\w.-]+\/[\w.-]+)((?:\/[\w.-]+)*)@([\w./-]+)$/.exec(action) ?? [];
  if (name === '') throw new Error(`${action} no es una acción de GitHub`);
  if (/^[0-9a-f]{40}$/.test(ref)) return action;
  const commit = await resolve(name, ref, repo);
  if (commit === undefined) throw new Error(`${action} no existe en GitHub`);
  return `${name}${path}@${commit}`;
}

async function resolve(name: string, ref: string, repo: string): Promise<string | undefined> {
  const found = await execute('git', ['ls-remote', `https://github.com/${name}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`, `refs/heads/${ref}`], { cwd: repo, timeoutMs: 60_000 });
  // Una etiqueta anotada apunta a otro objeto: el commit es el que termina en ^{}.
  const lines = found.stdout.trim().split('\n').filter((line) => line !== '');
  return (lines.find((line) => line.endsWith('^{}')) ?? lines[0])?.split('\t')[0];
}
