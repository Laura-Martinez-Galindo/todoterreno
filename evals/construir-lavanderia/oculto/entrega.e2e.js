import { expect, test } from 'playwright/test';
import { abrir, entregados, pendiente, reiniciar } from './comun.js';

test.beforeEach(reiniciar);
test('cobra el saldo y pasa a entregados, también al recargar', async ({ page }) => {
  await abrir(page, 'Rosa', 'Cobrar $ 28.000');
  await page.getByRole('button', { name: 'Cobrar $ 28.000' }).click();
  await expect(pendiente(page, 'Rosa')).toHaveCount(0);
  await expect(entregados(page)).toContainText('Rosa');
  await expect(entregados(page)).toContainText('$ 28.000');
  await page.reload();
  await expect(entregados(page)).toContainText('$ 28.000');
  await expect(pendiente(page, 'Rosa')).toHaveCount(0);
  await expect(pendiente(page, 'Iván')).toHaveCount(1);
});
