import type { Commands } from '../workflow/ports.ts';
import { execute } from './process.ts';

export const shellCommands = (minutes: number): Commands => ({
  async run(command, cwd) {
    const result = await execute(command, [], { cwd, shell: true, timeoutMs: minutes * 60_000 });
    return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}`.trim() };
  },
});
