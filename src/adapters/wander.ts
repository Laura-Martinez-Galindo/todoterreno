import { chromium, type ElementHandle, type Page } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import { dice, pick, type Stumble } from '../core/wander.ts';
import { DESK } from './phone.ts';
import { allowOnly } from './proxy.ts';

const ACTIONS = 60;
const MAX_MS = 25_000;
const CONTROLS = 'a[href], button, input:not([type=hidden]):not([type=file]), select, textarea, [role=button], [role=tab], [role=menuitem], [role=checkbox], [role=switch], summary';
/** Lo que una persona escribe sin mala intención y un programa no espera. */
const WORDS = ['', ' ', '0', '-1', '99999999999', "O'Brien", 'ñandú 🙂', '<b>hola</b>', '31/02/2026', 'a'.repeat(300)];

interface Walk {
  readonly page: Page;
  readonly roll: () => number;
  readonly steps: string[];
}

const nameOf = (element: ElementHandle): Promise<string> =>
  element.evaluate((node) => {
    const item = node as unknown as { innerText?: string; getAttribute(name: string): string | null; tagName: string };
    const label = [item.innerText, item.getAttribute('aria-label'), item.getAttribute('placeholder'), item.getAttribute('name')].find((text) => text != null && text.trim() !== '');
    return (label ?? item.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 40);
  });

async function use(element: ElementHandle, { roll, steps }: Walk): Promise<void> {
  const name = await nameOf(element);
  const kind = await element.evaluate((node) => { const item = node as unknown as { tagName: string; type?: string }; return `${item.tagName} ${item.type ?? ''}`; });
  if (/^(TEXTAREA|INPUT (?!checkbox|radio|submit|button|reset|image|range|color))/.test(kind)) {
    const word = pick(WORDS, roll) ?? '';
    steps.push(`escribir «${word.slice(0, 20)}» en «${name}»`);
    await element.fill(word, { timeout: 1000 });
    if (roll() < 0.3) await element.press('Enter', { timeout: 1000 });
    return;
  }
  if (kind.startsWith('SELECT')) {
    const values = await element.evaluate((node) => [...(node as unknown as { options: Iterable<{ value: string }> }).options].map(({ value }) => value));
    steps.push(`escoger otra opción en «${name}»`);
    await element.selectOption(pick(values, roll) ?? [], { timeout: 1000 });
    return;
  }
  const twice = roll() < 0.15;
  steps.push(`${twice ? 'doble clic' : 'clic'} en «${name}»`);
  await (twice ? element.dblclick({ timeout: 1000 }) : element.click({ timeout: 1000 }));
}

async function step(walk: Walk, home: string): Promise<void> {
  const { page, roll, steps } = walk;
  if (new URL(page.url()).host !== new URL(home).host || roll() < 0.04) {
    steps.push('volver al comienzo');
    await page.goto(home, { timeout: 5000 });
    return;
  }
  if (roll() < 0.06) {
    steps.push('atrás');
    await page.goBack({ timeout: 2000 });
    return;
  }
  const visible: ElementHandle[] = [];
  for (const element of (await page.$$(CONTROLS)).slice(0, 80)) if ((await element.isVisible()) && (await element.isEnabled())) visible.push(element);
  const element = pick(visible, roll);
  if (element !== undefined) await use(element, walk);
}

/** Anota lo que nadie tiene que interpretar: el programa de la página se cayó o el servidor respondió con un error suyo. */
function listen({ page, steps }: Walk, host: string): Stumble[] {
  const found: Stumble[] = [];
  const note = (what: string): void => {
    if (found.length < 5 && !found.some((item) => item.what === what)) found.push({ what, steps: steps.slice(-6) });
  };
  page.on('pageerror', (error) => { note(`La página falló con «${error.message.split('\n')[0]?.slice(0, 200) ?? ''}»`); });
  page.on('crash', () => { note('La página se cerró de golpe'); });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() >= 500 && url.host === host) note(`El servidor respondió ${response.status()} a ${response.request().method()} ${url.pathname}`);
  });
  page.on('dialog', (dialog) => { void (steps.length % 2 === 0 ? dialog.accept() : dialog.dismiss()).catch(() => undefined); });
  return found;
}

/** Usa la aplicación sin saber qué hace, como quien toca todo. No gasta agentes. */
export async function wander(url: string, channel: AppConfig['browser'], hosts: readonly string[], seed: number): Promise<Stumble[]> {
  const proxy = await allowOnly(hosts);
  const browser = await chromium.launch({ channel, proxy: { server: proxy.url, bypass: '<-loopback>' } });
  try {
    const page = await (await browser.newContext({ viewport: DESK, acceptDownloads: false, serviceWorkers: 'block' })).newPage();
    const walk: Walk = { page, roll: dice(seed), steps: [] };
    const found = listen(walk, new URL(url).host);
    await page.goto(url);
    const end = Date.now() + MAX_MS;
    for (let count = 0; count < ACTIONS && Date.now() < end && !page.isClosed(); count++) {
      // Un botón tapado o una página que cambia en medio del clic no es un fallo.
      await step(walk, url).catch(() => undefined);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(300);
    return found;
  } finally {
    await browser.close();
    await proxy.close();
  }
}
