import { expect, test } from 'playwright/test';
import { abrir, entregados, entregar, reiniciar } from './comun.js';

test.beforeEach(reiniciar);
test('la segunda vez avisa y no cambia lo cobrado', async ({ page, request }) => {
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  expect((await entregar(request, 1, 0)).status()).toBe(200);
  await page.getByLabel('Descuento (%)').fill('50');
  // La pantalla puede avisar al cambiar el descuento o al cobrar: las dos sirven.
  const cobrar = page.getByRole('button', { name: /^Cobrar/ });
  await expect(page.getByText('Ese pedido ya se entregó').or(cobrar).first()).toBeVisible();
  if (await cobrar.isVisible()) await cobrar.click({ timeout: 1500 }).catch(() => undefined);
  await expect(page.getByText('Ese pedido ya se entregó')).toBeVisible();
  const otra = await entregar(request, 1, 50);
  expect(otra.status()).toBe(409);
  await page.reload();
  await expect(entregados(page)).toContainText('$ 28.000');
});
test('un pedido que se está lavando no se entrega', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('#pendientes li').filter({ hasText: 'Saúl' })).toHaveCount(1);
  await expect(page.locator('#pendientes li').filter({ hasText: 'Saúl' }).getByRole('button', { name: 'Entregar' })).toHaveCount(0);
  const respuesta = await entregar(request, 4, 0);
  expect(respuesta.status()).toBe(409);
  expect(await respuesta.json()).toEqual({ error: 'Ese pedido todavía no está listo' });
});
