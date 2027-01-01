import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { git } from './git.ts';
import { readJson, writeJson } from './files.ts';

const rules = z.array(z.string()).default([]);
const groups = z.array(z.looseObject({ hooks: z.array(z.looseObject({ args: z.array(z.string()).optional() })).default([]) })).default([]);
const settingsSchema = z.looseObject({
  permissions: z.looseObject({ allow: rules, ask: rules, deny: rules }).prefault({}),
  hooks: z.record(z.string(), groups).default({}),
});

const join2 = (current: readonly string[], own: readonly string[]): string[] => [...new Set([...current, ...own])];
const slashes = (path: string): string => path.replaceAll('\\', '/');

/** Lo que Claude Code debe cumplir en este proyecto. Conserva lo que la persona ya tenía. */
function chatSettings(before: unknown, command: string, hook: string): z.infer<typeof settingsSchema> {
  const settings = settingsSchema.parse(before ?? {});
  const own = { type: 'command', command: 'node', args: [hook], timeout: 3600, onFailure: 'block' };
  const others = (event: string) => (settings.hooks[event] ?? []).filter(({ hooks }) => !hooks.some(({ args }) => args?.some((item) => item.endsWith('/hooks/chat.ts')) === true));
  const papers = ['factory/**', '.factory/**', '.claude/settings*.json', '.claude/skills/todoterreno/**'];
  return {
    // Los commits son de la persona, sin firma de Claude.
    attribution: { commit: '', pr: '' },
    ...settings,
    permissions: {
      ...settings.permissions,
      allow: join2(settings.permissions.allow, [`Bash(${command} *)`, `PowerShell(${command} *)`]),
      ask: join2(settings.permissions.ask, ['Edit(/factory.config.json)']),
      deny: join2(settings.permissions.deny, papers.map((path) => `Edit(/${path})`)),
    },
    hooks: {
      ...settings.hooks,
      PreToolUse: [...others('PreToolUse'), { matcher: 'AskUserQuestion|Bash|PowerShell', hooks: [own] }],
      PostToolUse: [...others('PostToolUse'), { matcher: 'AskUserQuestion', hooks: [own] }],
    },
  };
}

/** Deja este proyecto listo para manejar la fábrica hablando con Claude Code. Lleva rutas de este computador, así que no entra en Git. */
export async function connect(repo: string, engine: string): Promise<string> {
  const command = `node "${slashes(resolve(engine, 'src', 'cli.ts'))}"`;
  const settings = join(repo, '.claude', 'settings.local.json');
  const skill = join(repo, '.claude', 'skills', 'todoterreno', 'SKILL.md');
  await writeJson(settings, chatSettings(await readJson(settings, z.unknown()), command, slashes(resolve(engine, 'src', 'hooks', 'chat.ts'))));
  await mkdir(dirname(skill), { recursive: true });
  await writeFile(skill, (await readFile(join(engine, 'chat', 'SKILL.md'), 'utf8')).replaceAll('{{factory}}', command).replaceAll('{{docs}}', `${engine.replaceAll('\\', '/')}/docs`));
  const exclude = resolve(repo, (await git(repo, 'rev-parse', '--git-path', 'info/exclude')).trim());
  const lines = (await readFile(exclude, 'utf8').catch(() => '')).split('\n');
  const missing = ['/.claude/settings.local.json', '/.claude/skills/todoterreno/', '/.factory/'].filter((line) => !lines.includes(line));
  await mkdir(dirname(exclude), { recursive: true });
  if (missing.length > 0) await writeFile(exclude, `${[...lines.filter((line, index) => line !== '' || index < lines.length - 1), ...missing].join('\n')}\n`);
  return 'Listo. Abre Claude Code en esta carpeta, en una conversación nueva, y dile qué quieres construir. Él maneja la fábrica y te pregunta en el chat.';
}
