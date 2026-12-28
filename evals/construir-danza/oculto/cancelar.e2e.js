import { expect, test } from 'playwright/test';
import { alta, baja, clase, llenar, reiniciar, verClase } from './comun.js';

const cancelar = async (page, telefono) => {
  await page.getByLabel('Celular').fill(telefono);
  await clase(page, 'Tango').getByRole('button', { name: 'Cancelar mi cupo' }).click();
};
test.beforeEach(reiniciar);
test('quien estaba primero en la lista recibe el cupo', async ({ page, request }) => {
  await llenar(request, 2);
  await page.goto('/');
  await cancelar(page, '+57 301-000-0000');
  await expect(page.getByText('Cancelaste tu cupo en Tango')).toBeVisible();
  await expect(clase(page, 'Tango')).toContainText('1 en espera');
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 1 });
  // La primera ya está adentro: si cancela, entra la segunda y no queda nadie esperando.
  expect((await baja(request, 2, '3010000001')).status()).toBe(200);
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 0 });
  expect((await alta(request, 2, 'Nueva', '3030000000')).status()).toBe(201);
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 1 });
});
test('quien sale de la lista no saca a nadie de la clase', async ({ request }) => {
  await llenar(request, 2);
  expect((await baja(request, 2, '3010000001')).status()).toBe(200);
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 1 });
});
test('quien no está inscrita recibe un aviso', async ({ page }) => {
  await page.goto('/');
  await cancelar(page, '3099999999');
  await expect(page.getByText('Ese celular no está en la clase')).toBeVisible();
});
