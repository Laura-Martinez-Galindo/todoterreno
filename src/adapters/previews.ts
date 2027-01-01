import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Browser, chromium } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import type { Look } from '../core/looks.ts';
import { alikeProblem, htmlProblem, type Places } from '../core/screens.ts';
import type { Preview, ScreenPage } from '../workflow/ports.ts';
import { withFonts } from './fonts.ts';
import { MEASURE_LOOK } from './measure.ts';
import { PHONE } from './phone.ts';

const PICTURES = 'capturas';
const SIZES = [{ name: 'celular', ...PHONE }, { name: 'computador', width: 1280, height: 800 }];

/** Corre dentro de la página: devuelve dónde quedó cada texto visible. */
const READ_PLACES = `(() => {
  const places = {};
  for (const element of document.querySelectorAll('body *')) {
    const text = [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent.trim()).join(' ').trim();
    const { x, y, width, height } = element.getBoundingClientRect();
    if (text !== '' && width > 0 && height > 0) places[text] ??= [Math.round(x), Math.round(y)];
  }
  return places;
})()`;

async function look(browser: Browser, file: string, target: string, name: string): Promise<{ problem: string } | { places: Places; look: Look }> {
  let places: Places = {};
  let seen: Look | null = null;
  for (const { name: size, width, height } of SIZES) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Solo abre su propio archivo: una propuesta no puede llamar a ningún sitio.
    await page.route('**/*', (route) => (route.request().url() === file ? route.continue() : route.abort()));
    await page.goto(file);
    await page.evaluate('document.fonts.ready.then(() => true)');
    const real = await page.evaluate<number>('document.documentElement.scrollWidth');
    await page.screenshot({ path: join(target, `${name}-${size}.png`), fullPage: true });
    places = await page.evaluate<Places>(READ_PLACES);
    seen = await page.evaluate<Look>(MEASURE_LOOK);
    await page.close();
    if (errors.length > 0) return { problem: `tiene un error: ${errors.join('; ')}` };
    if (real > width) return { problem: `no cabe en ${size}: mide ${real} píxeles de ancho y hay ${width}` };
  }
  if (seen === null || Object.keys(places).length === 0) return { problem: 'no muestra ningún texto' };
  return { places, look: seen };
}

const board = (names: readonly string[]): string => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Escoge una pantalla</title>
<style>body{margin:0;padding:24px;font:16px/1.5 system-ui;background:#eceff1;color:#1b2327}main{display:flex;flex-wrap:wrap;gap:32px}h2{margin:0 0 8px}iframe{border:1px solid #90a0a8;background:#fff}.ancha iframe{width:min(1280px,94vw);height:760px}section>iframe{width:${PHONE.width}px;height:${PHONE.height}px}</style></head>
<body><h1>Escoge una pantalla</h1><p>Responde con el número donde te lo preguntaron. Puedes agregar un ajuste, como «2, con los colores de la 1».</p>
<main>${names.map((name, index) => `<section><h2>${index + 1}</h2><iframe src="${name}" sandbox="allow-scripts" title="Opción ${index + 1} en celular"></iframe></section>`).join('')}</main>
${names.map((name, index) => `<div class="ancha"><h2>${index + 1}, en computador</h2><iframe src="${name}" sandbox="allow-scripts" title="Opción ${index + 1} en computador"></iframe></div>`).join('')}</body></html>`;

/** Abre las propuestas en un navegador vacío, comprueba que se vean bien y las deja juntas en `target`. */
export function previewer(channel: AppConfig['browser'], root: string): Preview {
  return async (id, folder, files) => {
    const target = join(root, id);
    await rm(target, { recursive: true, force: true });
    await mkdir(target, { recursive: true });
    const browser = await chromium.launch({ channel });
    const pages: (ScreenPage & { name: string; places: Places })[] = [];
    try {
      for (const name of files) {
        const html = await readFile(join(folder, name), 'utf8');
        const found = htmlProblem(html);
        if (found !== null) return { problem: `${name} ${found}` };
        await writeFile(join(target, name), await withFonts(html));
        const seen = await look(browser, pathToFileURL(join(target, name)).href, target, name.replace('.html', ''));
        if ('problem' in seen) return { problem: `${name} ${seen.problem}` };
        pages.push({ name, file: name, html, places: seen.places, look: seen.look });
      }
    } finally {
      await browser.close();
    }
    const alike = alikeProblem(pages);
    if (alike !== null) return { problem: alike };
    await writeFile(join(target, 'index.html'), board(files));
    const pictures = files.flatMap((name) => SIZES.map((size) => `${name.replace('.html', '')}-${size.name}.png`));
    await mkdir(join(folder, PICTURES), { recursive: true });
    for (const picture of pictures) await cp(join(target, picture), join(folder, PICTURES, picture));
    return { pages: pages.map(({ file, html, look }) => ({ file, html, look })), pictures: pictures.map((picture) => `${PICTURES}/${picture}`) };
  };
}
