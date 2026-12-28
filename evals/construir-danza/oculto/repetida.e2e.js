import { expect, test } from 'playwright/test';
import { alta, llenar, pedirCupo, reiniciar, verClase } from './comun.js';

test.beforeEach(reiniciar);
test('el mismo celular no entra dos veces, ni a la clase ni a la lista', async ({ page, request }) => {
  await llenar(request, 1);
  await page.goto('/');
  await pedirCupo(page, 'Tango', 'Otra vez', '+57 301-000-0001');
  await expect(page.getByText('Ya estás en esta clase')).toBeVisible();
  const dentro = await alta(request, 2, 'Ana', '301 000 0000');
  expect(dentro.status()).toBe(409);
  expect(await dentro.json()).toEqual({ error: 'Ya estás en esta clase' });
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 1 });
  expect((await alta(request, 1, 'Ana', '3010000000')).status()).toBe(201);
});
