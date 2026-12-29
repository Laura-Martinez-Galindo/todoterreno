import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalogText } from './core/catalog.ts';

const engine = join(import.meta.dirname, '..');
await mkdir(join(engine, 'docs'), { recursive: true });
await writeFile(join(engine, 'docs', 'agentes.md'), catalogText((file) => existsSync(join(engine, file))));
