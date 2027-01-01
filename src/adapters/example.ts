import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import { paletteText } from '../core/palette.ts';
import type { Example } from '../workflow/open-app.ts';
import { isMissing } from './files.ts';

const TYPES: Readonly<Record<string, string>> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_BYTES = 15_000_000;
const NAME = 'persona.png';

/** Corre dentro de una página vacía: achica la imagen, la pasa a PNG y toma una muestra de sus colores. */
const READ = `async (source) => {
  const picture = new Image();
  picture.src = source;
  await picture.decode();
  const draw = (most) => {
    const scale = Math.min(1, most / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const brush = canvas.getContext('2d');
    brush.imageSmoothingEnabled = most > 400;
    brush.fillStyle = '#fff';
    brush.fillRect(0, 0, canvas.width, canvas.height);
    brush.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return { canvas, brush };
  };
  const small = draw(240);
  return { png: draw(1400).canvas.toDataURL('image/png').split(',')[1], pixels: [...small.brush.getImageData(0, 0, small.canvas.width, small.canvas.height).data] };
}`;

/** La captura de algo que le gusta a la persona. Queda en `.factory`, que no va a Git: puede mostrar datos suyos. */
export function exampleIn(folder: string, channel: AppConfig['browser']): Example {
  const kept = join(folder, NAME);
  return {
    async save(file) {
      const type = TYPES[extname(file).toLowerCase()];
      if (type === undefined) throw new Error('La captura debe ser PNG, JPG o WebP.');
      if ((await stat(file)).size > MAX_BYTES) throw new Error('La captura pesa más de 15 MB. Usa una más pequeña.');
      const source = `data:${type};base64,${(await readFile(file)).toString('base64')}`;
      const browser = await chromium.launch({ channel });
      try {
        const page = await browser.newPage();
        const { png, pixels } = await page.evaluate<{ png: string; pixels: number[] }>(`(${READ})(${JSON.stringify(source)})`).catch(() => { throw new Error('No se pudo abrir la captura. Comprueba que sea una imagen.'); });
        await mkdir(folder, { recursive: true });
        await writeFile(kept, Buffer.from(png, 'base64'));
        return paletteText(pixels);
      } finally {
        await browser.close();
      }
    },
    async place(target) {
      await mkdir(target, { recursive: true });
      return copyFile(kept, join(target, NAME)).then(() => NAME, (error: unknown) => {
        if (isMissing(error)) return null;
        throw error;
      });
    },
  };
}
