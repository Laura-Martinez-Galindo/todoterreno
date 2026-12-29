import type { Commands } from '../workflow/ports.ts';
import { execute } from './process.ts';

export const shellCommands = (minutes: number, env: NodeJS.ProcessEnv): Commands => ({
  async run(command, cwd, timeoutMs = minutes * 60_000) {
    const result = await execute(command, [], { cwd, shell: true, timeoutMs, env });
    return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}`.trim() };
  },
});
