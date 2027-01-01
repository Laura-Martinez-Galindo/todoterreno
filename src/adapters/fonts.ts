import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT_FOLDER, fontFile, fontsIn } from '../core/looks.ts';

const packageOf = (name: string): string => dirname(fileURLToPath(import.meta.resolve(`@fontsource-variable/${fontFile(name).replace('.woff2', '')}`)));
const sourceOf = (name: string): string => join(packageOf(name), 'files', fontFile(name).replace('.woff2', '-latin-wght-normal.woff2'));

/** Mete en la página las letras que nombra, para que se vea igual en cualquier computador. */
export async function withFonts(html: string): Promise<string> {
  const faces = await Promise.all(
    fontsIn(html).map(async (name) => `@font-face{font-family:"${name}";font-weight:100 900;src:url(data:font/woff2;base64,${await readFile(sourceOf(name), 'base64')}) format("woff2")}`),
  );
  return faces.length === 0 ? html : html.replace(/<head[^>]*>/i, (head) => `${head}<style>${faces.join('')}</style>`);
}

/** Deja al lado de DESIGN.md las letras que nombra, con su licencia. */
export async function placeFonts(style: string): Promise<void> {
  const folder = join(dirname(style), FONT_FOLDER);
  const names = fontsIn(await readFile(style, 'utf8'));
  if (names.length > 0) await mkdir(folder, { recursive: true });
  for (const name of names) {
    await copyFile(sourceOf(name), join(folder, fontFile(name)));
    await copyFile(join(packageOf(name), 'LICENSE'), join(folder, fontFile(name).replace('.woff2', '-LICENCIA.txt')));
  }
}
