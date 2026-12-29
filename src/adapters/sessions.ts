import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type Session, sessionSchema } from '../core/health.ts';

const pathIn = (repo: string): string => join(repo, '.factory', 'sesiones.jsonl');

export async function saveSession(repo: string, session: Session): Promise<void> {
  await mkdir(dirname(pathIn(repo)), { recursive: true });
  await appendFile(pathIn(repo), `${JSON.stringify(session)}\n`);
}

/** Una línea cortada, por ejemplo si se apagó el computador, no daña las demás. */
export async function loadSessions(repo: string): Promise<Session[]> {
  const text = await readFile(pathIn(repo), 'utf8').catch(() => '');
  return text.split('\n').flatMap((line) => {
    try {
      return [sessionSchema.parse(JSON.parse(line))];
    } catch {
      return [];
    }
  });
}
