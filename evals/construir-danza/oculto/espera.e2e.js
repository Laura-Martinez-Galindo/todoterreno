import { expect, test } from 'playwright/test';
import { clase, llenar, pedirCupo, reiniciar, verClase } from './comun.js';

test.beforeEach(reiniciar);
test('una clase llena ofrece la lista y dice el puesto', async ({ page, request }) => {
  await llenar(request, 1);
  await page.goto('/');
  await expect(clase(page, 'Tango').getByRole('button', { name: 'Entrar a la lista de espera' })).toBeVisible();
  await expect(clase(page, 'Tango')).toContainText('1 en espera');
  await expect(clase(page, 'Salsa').getByRole('button', { name: 'Inscribirme' })).toBeVisible();
  await expect(clase(page, 'Salsa')).not.toContainText('en espera');
  await pedirCupo(page, 'Tango', 'Berta', '302 000 0000');
  await expect(page.getByText('Quedaste en la lista de espera de Tango, puesto 2')).toBeVisible();
  await expect(clase(page, 'Tango')).toContainText('2 en espera');
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 2 });
});
test('con cupo, todo sigue igual', async ({ page, request }) => {
  await page.goto('/');
  await pedirCupo(page, 'Tango', 'Berta', '3020000000');
  await expect(page.getByText('Quedaste en Tango', { exact: true })).toBeVisible();
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 0 });
});
