import type { Dependencies } from './workflow/ports.ts';
import type { PersonAction } from './core/state.ts';
import { ENV } from './adapters/process.ts';
import { checkFacts } from './adapters/links.ts';
import { claudeAgents } from './adapters/claude.ts';
import { fileStore, loadConfig } from './adapters/store.ts';
import { git, gitRepository, gitWorkspace } from './adapters/git.ts';
import { gitHub } from './adapters/github.ts';
import { join } from 'node:path';
import { openAny } from './adapters/open.ts';
import { browserOf } from './core/apps.ts';
import { parseWorkflow } from './adapters/pipeline.ts';
import { previewer } from './adapters/previews.ts';
import { projectCommands, shellCommands } from './adapters/commands.ts';
import { publisher } from './adapters/publisher.ts';
import { copiesFolder } from './adapters/sandbox.ts';
import { saveSession } from './adapters/sessions.ts';
import { exampleIn } from './adapters/example.ts';
import { snapshotter } from './adapters/snapshots.ts';
import { styleChecker } from './adapters/style.ts';
import { placeFonts } from './adapters/fonts.ts';

export const engine = join(import.meta.dirname, '..');

export interface Context extends Dependencies {
  readonly repo: string;
}

export async function openContext(cwd: string, log: (message: string) => void): Promise<Context> {
  const repo = (await git(cwd, 'rev-parse', '--show-toplevel')).trim();
  const config = await loadConfig(repo, 'HEAD');
  const browser = browserOf(config.app);
  const store = fileStore(repo, join(engine, 'skills'), config);
  return {
    repo,
    config,
    log,
    checkFacts,
    parseWorkflow,
    checkStyle: styleChecker(join(repo, '.factory', 'pantallas', 'estilo')),
    placeFonts,
    remote: config.release === null ? null : gitHub(repo, config.release),
    // Publicar corre un comando que aprobó la persona, no código de un agente: es el único que recibe sus claves.
    publisher: config.release?.production == null ? null : publisher(config.release.production, shellCommands(config.limits.minutes, ENV), repo),
    preview: previewer(browser, join(repo, '.factory', 'pantallas')),
    snapshot: snapshotter(browser),
    example: exampleIn(join(repo, '.factory', 'referencia'), browser),
    agents: claudeAgents(config, engine, log, { record: (session) => saveSession(repo, session), tastes: () => store.tastes() }),
    commands: projectCommands(config, config.limits.minutes),
    repository: gitRepository(repo),
    store,
    workspace: async () => gitWorkspace(repo, await copiesFolder(config.isolation)),
    openApp: (copy) => (config.app === null ? Promise.resolve(null) : openAny(config.app, copy, join(repo, '.factory', 'evidence'), config)),
  };
}

export async function changedFiles({ kind, id }: PersonAction, { repo }: Context): Promise<string[]> {
  if (!kind.startsWith('review-')) return [];
  const names = await git(repo, 'diff', '--name-only', '--no-renames', '-z', `HEAD...factory/${id}`);
  return names.split('\0').filter((name) => name !== '');
}
