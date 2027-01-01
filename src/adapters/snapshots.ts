import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import type { Snapshot } from '../workflow/ports.ts';
import { isPublic } from './links.ts';

const SIZE = { width: 1280, height: 900 };
const WAIT_MS = 20_000;

/** Toma una foto de cada página en un navegador vacío. La que no abre se salta: es una ayuda, no un requisito. */
export const snapshotter = (channel: AppConfig['browser']): Snapshot => async (urls, folder) => {
  const taken: (string | null)[] = [];
  await mkdir(folder, { recursive: true });
  const browser = await chromium.launch({ channel });
  try {
    for (const [index, url] of urls.entries()) {
      const page = await browser.newPage({ viewport: SIZE });
      // Las direcciones vienen de un agente: la página no puede pedir nada a este computador ni a su red.
      await page.route('**/*', (route) => (isPublic(route.request().url()) ? route.continue() : route.abort()));
      const name = `${index + 1}.png`;
      const opened = isPublic(url) ? await page.goto(url, { timeout: WAIT_MS }).then((answer) => answer?.ok() === true, () => false) : false;
      if (opened) await page.waitForTimeout(1500);
      taken.push(opened && (await page.screenshot({ path: join(folder, name) }).then(() => true, () => false)) ? name : null);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return taken;
};
