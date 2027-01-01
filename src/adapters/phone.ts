import { chromium } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import type { Look } from '../core/looks.ts';
import type { Measures } from '../workflow/open-app.ts';
import { MEASURE_LOOK } from './measure.ts';
import { allowOnly } from './proxy.ts';

/** El celular más angosto que se revisa. */
export const PHONE = { width: 360, height: 740 };
export const DESK = { width: 1280, height: 800 };

/**
 * Corre dentro de la página: los textos y controles que se salen de la pantalla o de una caja que los recorta.
 * No cuenta lo que se puede deslizar, lo que termina en puntos suspensivos a propósito ni lo escondido para lectores de pantalla.
 */
const OUTSIDE = `[...document.querySelectorAll('body *')].filter((element) => {
  const own = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim() !== '');
  if (own.length === 0 && !element.matches('button, input, select, textarea, a')) return false;
  const range = document.createRange();
  range.selectNodeContents(element);
  const text = own.length > 0 ? range.getBoundingClientRect() : element.getBoundingClientRect();
  if (text.width === 0 || getComputedStyle(element).visibility === 'hidden') return false;
  let limit = innerWidth;
  for (let box = element; box !== null; box = box.parentElement) {
    const { overflowX, textOverflow } = getComputedStyle(box);
    const { right, width } = box.getBoundingClientRect();
    if (width <= 1 || overflowX === 'auto' || overflowX === 'scroll' || (textOverflow === 'ellipsis' && overflowX !== 'visible')) return false;
    if (overflowX !== 'visible' && box !== document.body && box !== document.documentElement) limit = Math.min(limit, right);
  }
  return text.right > limit + 1 && text.left < innerWidth * 3;
}).map((element) => (element.textContent.trim() || element.getAttribute('aria-label') || element.tagName.toLowerCase()).slice(0, 60)).slice(0, 3)`;

/** Mide la primera pantalla: qué no cabe en un celular y cómo se ve en un computador. */
export async function measureApp(url: string, channel: AppConfig['browser'], hosts: readonly string[]): Promise<Measures> {
  const proxy = await allowOnly(hosts);
  try {
    const browser = await chromium.launch({ channel, proxy: { server: proxy.url, bypass: '<-loopback>' } });
    try {
      const page = await browser.newPage({ viewport: PHONE });
      await page.goto(url);
      await page.waitForTimeout(500);
      const real = await page.evaluate<number>('document.documentElement.scrollWidth');
      const texts = await page.evaluate<string[]>(OUTSIDE);
      const fits = real <= PHONE.width && texts.length === 0;
      await page.setViewportSize(DESK);
      const look = await page.evaluate<Look>(MEASURE_LOOK);
      return { look, tooWide: fits ? null : `En un celular de ${PHONE.width} píxeles, la primera pantalla no cabe o recorta algo${texts.length > 0 ? `: «${texts.join('», «')}»` : ` (mide ${real} de ancho)`}` };
    } finally {
      await browser.close();
    }
  } finally {
    await proxy.close();
  }
}
