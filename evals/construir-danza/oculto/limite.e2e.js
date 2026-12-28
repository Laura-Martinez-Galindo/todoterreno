import { expect, test } from 'playwright/test';
import { clase, llenar, pedirCupo, reiniciar, verClase } from './comun.js';

test.beforeEach(reiniciar);
test('la lista tiene tres puestos', async ({ page, request }) => {
  await llenar(request, 3);
  await page.goto('/');
  await expect(clase(page, 'Tango')).toContainText('3 en espera');
  const boton = clase(page, 'Tango').getByRole('button', { name: /espera/ });
  if ((await boton.count()) > 0 && (await boton.isEnabled())) await pedirCupo(page, 'Tango', 'Cuarta', '3040000000');
  await expect(page.getByText('La lista de espera está llena').first()).toBeVisible();
  const respuesta = await request.post('/api/clases/2/inscripciones', { data: { nombre: 'Cuarta', telefono: '3040000000' } });
  expect(respuesta.status()).toBe(409);
  expect(await respuesta.json()).toEqual({ error: 'La lista de espera está llena' });
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 3 });
});
