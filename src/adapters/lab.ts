import { appSchema, browserOf } from '../core/apps.ts';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type Config } from '../core/config.ts';
import { caseSchema, improvementSchema } from '../core/evals.ts';
import { STEPS } from '../core/handoffs.ts';
import { instructionFiles, withoutSources } from '../core/skills.ts';
import type { Lab } from '../workflow/ports.ts';
import { openApp } from './app.ts';
import { freePort } from './launch.ts';
import { claudeAgents } from './claude.ts';
import { checkFacts } from './links.ts';
import { readJson, writeJson } from './files.ts';
import { names, trials } from './trials.ts';

/** Los casos y las instrucciones viven en la carpeta de la fábrica, así una mejora sirve en todos los proyectos. */
export function fileLab(engine: string, config: Config, log: (message: string) => void): Lab {
  const meter = { usd: 0 };
  const cases = join(engine, 'evals');
  const improvements = join(engine, 'improvements');
  const required = async <T>(value: Promise<T | null>, path: string): Promise<T> => {
    const found = await value;
    if (found === null) throw new Error(`Falta ${path}`);
    return found;
  };
  return {
    async cases(step: string) {
      const all = await Promise.all((await names(cases)).map(async (name) => ({ ...(await required(readJson(join(cases, name, 'caso.json'), caseSchema), `evals/${name}/caso.json`)), name })));
      return all.filter((item) => item.step === step);
    },
    async instructions(step) {
      const files = instructionFiles(STEPS[step].role, step, { app: '', ticket: { profiles: ['frontend'], misuse: [{ criterion: 'C1' }] } });
      return new Map(await Promise.all(files.map(async (file) => [file, await readFile(join(engine, file), 'utf8')] as const)));
    },
    async openApp({ start, url }, cwd) {
      // Las repeticiones corren a la vez: cada una abre la aplicación en su propio puerto.
      const port = String(await freePort());
      return openApp(appSchema.parse({ start: start.replaceAll('{port}', port), url: url.replaceAll('{port}', port), browser: browserOf(config.app) }), cwd, join(cwd, '.evidencia'));
    },
    agents: (changes) => claudeAgents(config, engine, log, { changes, meter }),
    async inProject(name, work) {
      const cwd = await mkdtemp(join(tmpdir(), 'factory-caso-'));
      try {
        if (name !== null) await cp(join(cases, name, 'proyecto'), cwd, { recursive: true });
        return await work(cwd);
      } finally {
        await rm(cwd, { recursive: true, force: true, maxRetries: 5 });
      }
    },
    ...trials(cases, config),
    checkFacts,
    skills: (names) => Promise.all(names.map(async (name) => withoutSources(await readFile(join(engine, 'skills', `${name}.md`), 'utf8')))),
    async addCase({ name, ...item }, files) {
      const root = join(cases, name);
      if (await access(root).then(() => true, () => false)) throw new Error(`Ya existe un caso llamado ${name}`);
      for (const { path, content } of files) {
        await mkdir(dirname(join(root, 'proyecto', path)), { recursive: true });
        await writeFile(join(root, 'proyecto', path), content);
      }
      await writeJson(join(root, 'caso.json'), caseSchema.parse(item));
    },
    removeCase: (name) => rm(join(cases, name), { recursive: true, force: true }),
    async improvements() {
      const files = (await names(improvements)).filter((name) => /^M\d+\.json$/.test(name));
      return Promise.all(files.map((name) => required(readJson(join(improvements, name), improvementSchema), name)));
    },
    saveImprovement: (improvement) => writeJson(join(improvements, `${improvement.id}.json`), improvementSchema.parse(improvement)),
    async writeInstructions(files) {
      for (const [file, text] of files) await writeFile(join(engine, file), text);
    },
  };
}
