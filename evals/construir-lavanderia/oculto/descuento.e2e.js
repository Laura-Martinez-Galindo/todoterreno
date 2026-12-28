import { expect, test } from 'playwright/test';
import { abrir, entregados, entregar, reiniciar } from './comun.js';

test.beforeEach(reiniciar);
test('lo que se ve antes de cobrar es lo que se cobra', async ({ page }) => {
  await abrir(page, 'Iván', 'Cobrar $ 37.350');
  await page.getByLabel('Descuento (%)').fill('10');
  await expect(page.getByRole('button', { name: 'Cobrar $ 33.600' })).toBeVisible();
  await page.getByRole('button', { name: 'Cobrar $ 33.600' }).click();
  await expect(entregados(page)).toContainText('$ 33.600');
});
test('con abono, el descuento va sobre el total', async ({ page }) => {
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  await page.getByLabel('Descuento (%)').fill('15');
  await page.getByRole('button', { name: 'Cobrar $ 20.800' }).click();
  await expect(entregados(page)).toContainText('$ 20.800');
});
test('si el abono ya cubre todo, cobra cero y nunca un valor negativo', async ({ request }) => {
  const saldo = await request.get('/api/pedidos/3/saldo?descuento=10');
  expect(await saldo.json()).toEqual({ saldo: 0 });
  expect((await (await entregar(request, 3, 10)).json()).cobrado).toBe(0);
});
