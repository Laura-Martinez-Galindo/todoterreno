import { readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { active, MOST, type Taste, tasteSchema } from '../core/tastes.ts';
import type { TasteBook } from '../workflow/tastes.ts';
import { isMissing, readJson, writeJson } from './files.ts';

/** Lo que vale en todos los proyectos vive en la carpeta de la persona, nunca en un repositorio. */
export const HOME = join(homedir(), '.todoterreno', 'gustos');

async function load(folder: string): Promise<Taste[]> {
  const names = await readdir(folder).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  const files = names.filter((name) => /^[GM]\d{3,}\.json$/.test(name)).sort();
  return (await Promise.all(files.map((name) => readJson(join(folder, name), tasteSchema)))).filter((taste) => taste !== null);
}

const next = (kind: 'G' | 'M', tastes: readonly Taste[]): string => `${kind}${String(Number(tastes.at(-1)?.id.slice(1) ?? 0) + 1).padStart(3, '0')}`;

/** Las correcciones y los gustos de la persona: los de este proyecto en `folder` y los de todos en `home`. */
export function tasteBook(folder: string, home: string): TasteBook {
  const write = (place: string, taste: Taste): Promise<void> => writeJson(join(place, `${taste.id}.json`), tasteSchema.parse(taste));
  const tastes = async (): Promise<Taste[]> => [...(await load(folder)), ...(await load(home))];
  return {
    tastes,
    async proposeTaste(draft) {
      const taste: Taste = { ...draft, id: next('G', await load(folder)), keep: 'ask' };
      await write(folder, taste);
      return taste;
    },
    async saveTaste(taste) {
      if (taste.keep !== 'no' && active(await tastes()).length >= MOST) throw new Error(`Ya hay ${MOST} correcciones y gustos guardados, y más que eso estorba. Quita uno que ya no valga: factory recordar los muestra y factory olvidar <id> quita uno.`);
      if (taste.keep === 'everywhere') await write(home, { ...taste, id: next('M', await load(home)) });
      await write(folder, taste);
    },
    async forgetTaste(id) {
      const found = active(await tastes()).find((taste) => taste.id === id);
      if (found === undefined) throw new Error(`No hay ningún gusto ${id}. Para verlos: factory recordar`);
      await rm(join(id.startsWith('M') ? home : folder, `${id}.json`));
      return found;
    },
  };
}
