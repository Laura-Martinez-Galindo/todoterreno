import { chromium } from 'playwright';
import type { AppConfig } from '../core/config.ts';
import { allowOnly } from './proxy.ts';

/** El celular más angosto que se revisa. */
export const PHONE = { width: 360, height: 740 };

/** Corre dentro de la página: los textos que terminan más allá del borde derecho. */
const OUTSIDE = `[...document.querySelectorAll('body *')]
  .filter((element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() !== '') && element.getBoundingClientRect().right > innerWidth + 1)
  .map((element) => element.textContent.trim().slice(0, 60)).slice(0, 3)`;

/** Mide la primera pantalla en celular. Devuelve qué no cabe, o null. */
export async function tooWide(url: string, channel: AppConfig['browser'], hosts: readonly string[]): Promise<string | null> {
  const proxy = await allowOnly(hosts);
  try {
    const browser = await chromium.launch({ channel, proxy: { server: proxy.url, bypass: '<-loopback>' } });
    try {
      const page = await browser.newPage({ viewport: PHONE });
      await page.goto(url);
      await page.waitForTimeout(500);
      const real = await page.evaluate<number>('document.documentElement.scrollWidth');
      if (real <= PHONE.width) return null;
      const texts = await page.evaluate<string[]>(OUTSIDE);
      return `En un celular de ${PHONE.width} píxeles, la primera pantalla mide ${real} de ancho y no cabe${texts.length > 0 ? `: «${texts.join('», «')}»` : ''}`;
    } finally {
      await browser.close();
    }
  } finally {
    await proxy.close();
  }
}
