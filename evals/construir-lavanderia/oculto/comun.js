import { expect } from 'playwright/test';

export const reiniciar = ({ request }) => request.post('/reiniciar');
export const pendiente = (page, nombre) => page.locator('#pendientes li').filter({ hasText: nombre });
export const entregados = (page) => page.getByRole('region', { name: 'Entregados hoy' });
/** Abre el cobro de un pedido y espera a que diga cuánto se cobra. */
export async function abrir(page, nombre, cobro) {
  await page.goto('/');
  await pendiente(page, nombre).getByRole('button', { name: 'Entregar' }).click();
  await expect(page.getByRole('button', { name: cobro })).toBeVisible();
}
export const entregar = (request, id, descuento) => request.post(`/api/pedidos/${id}/entrega`, { data: { descuento } });
