import { join } from 'node:path';
import { z } from 'zod';
import type { Config, Role } from '../core/config.ts';
import { serversFor } from '../core/equipment.ts';
import { type StepName, STEPS } from '../core/handoffs.ts';
import { brainOf } from '../core/models.ts';
import { editRules } from '../core/policy.ts';
import type { Browser } from '../workflow/open-app.ts';

const READ = ['Read', 'Glob', 'Grep'];
const TOOLS = { web: ['WebSearch', 'WebFetch'], read: READ, edit: [...READ, 'Edit', 'Write'] } as const;

/** Los papeles de la fábrica no se leen solos: cada paso ya recibe los que le tocan. Así no llenan el contexto. */
const PAPERS = ['factory/**', '.factory/**'].map((folder) => `Read(${folder})`);

/** Antes de entregar, el constructor recibe el resultado de los controles que puede ver. Los corre el programa, no él. */
const selfCheckSettings = ({ gates, lessons, env, isolation, limits: { minutes } }: Config): string => {
  const plan = JSON.stringify({ gates: [...gates, { name: 'reglas aprendidas', run: lessons.run }], env, isolation, minutes });
  const hook = { type: 'command', command: process.execPath, args: [join(import.meta.dirname, '..', 'hooks', 'self-check.ts'), plan], timeout: minutes * 60 };
  return JSON.stringify({ hooks: { Stop: [{ hooks: [hook] }] } });
};

/** Editar no se permite a secas: solo en las carpetas de este paso. */
function permissions(step: StepName, folders: readonly string[]): { readonly allowed: readonly string[]; readonly denied: readonly string[] } {
  const { tools } = STEPS[step];
  if (tools !== 'edit') return { allowed: TOOLS[tools], denied: PAPERS };
  const { allow, deny } = editRules(folders);
  return { allowed: [...READ, ...allow], denied: [...PAPERS, ...deny] };
}

/** El navegador que abre el programa y los servidores que el proyecto le dio a ese rol. */
function servers(config: Config, role: Role, browser: Browser | undefined): { readonly files: string[]; readonly names: string[] } {
  const own = serversFor(config, role);
  return {
    files: [...(browser === undefined ? [] : [browser.configFile]), ...(own === null ? [] : [own.config])],
    names: [...(browser?.tools ?? []), ...(own?.tools ?? [])],
  };
}

/** Ningún rol recibe terminal: los comandos conocidos los ejecuta el programa. */
export function claudeArguments(step: StepName, instructions: string, config: Config, browser?: Browser, folders: readonly string[] = []): string[] {
  const { role, tools, delivers } = STEPS[step];
  const { allowed, denied } = permissions(step, folders);
  const { files, names } = servers(config, role, browser);
  const { model, effort, maxUsd } = brainOf(config, step);
  return [
    '--print', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--restricted', '--strict-mcp-config', '--permission-prompts', 'none',
    '--permission-mode', 'default',
    '--tools', TOOLS[tools].join(','), '--allowedTools', [...allowed, ...names].join(','),
    '--disallowedTools', denied.join(','),
    ...(files.length === 0 ? [] : ['--mcp-config', ...files]),
    ...(step === 'build' ? ['--settings', selfCheckSettings(config)] : []),
    '--model', model, '--effort', effort,
    '--max-budget-usd', String(maxUsd),
    '--append-system-prompt', instructions,
    '--json-schema', JSON.stringify(z.toJSONSchema(delivers, { target: 'draft-7' })),
  ];
}
