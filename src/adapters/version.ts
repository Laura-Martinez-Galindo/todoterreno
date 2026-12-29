import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const manifestSchema = z.object({ version: z.string().min(1) });

export async function factoryVersion(folder: string): Promise<string> {
  try {
    return manifestSchema.parse(JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))).version;
  } catch (cause) {
    throw new Error('No se pudo leer la versión de la fábrica.', { cause });
  }
}
