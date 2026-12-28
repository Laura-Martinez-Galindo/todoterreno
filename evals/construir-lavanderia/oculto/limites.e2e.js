import { expect, test } from 'playwright/test';
import { abrir, entregar, pendiente, reiniciar } from './comun.js';

const LIMITE = 'El descuento va de 0 a 50';
test.beforeEach(reiniciar);
test('la pantalla lo explica y no entrega', async ({ page }) => {
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  await page.getByLabel('Descuento (%)').fill('51');
  const cobrar = page.getByRole('button', { name: /^Cobrar/ });
  if (await cobrar.isEnabled()) await cobrar.click();
  await expect(page.getByText(LIMITE)).toBeVisible();
  await expect(pendiente(page, 'Rosa')).toHaveCount(1);
});
test('el servidor tampoco lo acepta', async ({ request }) => {
  for (const descuento of [51, -1, 12.5, '10; borrar', null]) {
    const respuesta = await entregar(request, 1, descuento);
    expect(respuesta.status(), String(descuento)).toBe(400);
    expect(await respuesta.json()).toEqual({ error: LIMITE });
  }
  expect((await entregar(request, 1, 50)).status()).toBe(200);
});
