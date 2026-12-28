import { expect, test } from 'playwright/test';
import { abrir, pendiente, reiniciar } from './comun.js';

test.beforeEach(reiniciar);
test('sin conexión avisa, no pierde el pedido y deja intentar otra vez', async ({ page }) => {
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  await page.route('**/entrega', (route) => route.abort());
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await expect(page.getByText('No hay conexión. Intenta otra vez')).toBeVisible();
  await expect(pendiente(page, 'Rosa')).toHaveCount(1);
  await page.unroute('**/entrega');
  if ((await page.getByRole('button', { name: /^Cobrar/ }).count()) === 0) await pendiente(page, 'Rosa').getByRole('button', { name: 'Entregar' }).click();
  await page.getByRole('button', { name: 'Cobrar $ 28.000' }).click();
  await expect(pendiente(page, 'Rosa')).toHaveCount(0);
});
test('sin entregas dice que no hay, y cabe en un celular', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('/');
  await expect(page.getByText('Todavía no hay entregas hoy')).toBeVisible();
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
