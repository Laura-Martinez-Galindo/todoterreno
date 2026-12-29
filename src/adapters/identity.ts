import { identityProblem } from '../core/identity.ts';
import { execute } from './process.ts';

/** Lo que Git pondría como autor en este proyecto. No acepta el nombre que Git inventa a partir del computador. */
export async function requireIdentity(cwd: string): Promise<void> {
  const read = async (role: string): Promise<string> => (await execute('git', ['-c', 'user.useConfigOnly=true', 'var', `GIT_${role}_IDENT`], { cwd })).stdout;
  for (const role of ['AUTHOR', 'COMMITTER']) {
    const [, name = '', email = ''] = /^(.*) <(.*)> \d+ [+-]\d{4}$/.exec((await read(role)).trim()) ?? [];
    const problem = identityProblem(name, email);
    if (problem !== null) throw new Error(problem);
  }
}
