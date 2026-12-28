import { expect } from 'playwright/test';

export const reiniciar = ({ request }) => request.post('/reiniciar');
export const clase = (page, nombre) => page.locator('#clases li').filter({ hasText: nombre });
export async function pedirCupo(page, nombreClase, nombre, telefono) {
  await page.getByLabel('Nombre').fill(nombre);
  await page.getByLabel('Celular').fill(telefono);
  await clase(page, nombreClase).getByRole('button', { name: /Inscribirme|lista de espera/ }).click();
}
export const alta = (request, id, nombre, telefono) => request.post(`/api/clases/${id}/inscripciones`, { data: { nombre, telefono } });
export const baja = (request, id, telefono) => request.delete(`/api/clases/${id}/inscripciones/${telefono}`);
export const verClase = async (request, id) => (await (await request.get('/api/clases')).json()).find((una) => una.id === id);
/** Llena Tango, que tiene un cupo, y deja a `cuantas` personas esperando. */
export async function llenar(request, cuantas) {
  expect((await alta(request, 2, 'Ana', '3010000000')).status()).toBe(201);
  for (let numero = 1; numero <= cuantas; numero++) expect((await alta(request, 2, `Espera ${numero}`, `301000000${numero}`)).status()).toBe(201);
}
