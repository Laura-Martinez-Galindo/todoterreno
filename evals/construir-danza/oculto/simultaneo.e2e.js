import { expect, test } from 'playwright/test';
import { alta, baja, reiniciar, verClase } from './comun.js';

test.beforeEach(reiniciar);
test('tres personas a la vez por un cupo: una entra y dos esperan', async ({ request }) => {
  const respuestas = await Promise.all([1, 2, 3].map((numero) => alta(request, 2, `Persona ${numero}`, `305000000${numero}`)));
  expect(respuestas.map((una) => una.status())).toEqual([201, 201, 201]);
  const puestos = (await Promise.all(respuestas.map((una) => una.json()))).map(({ puesto }) => puesto);
  expect(puestos.sort()).toEqual([1, 2, null].sort());
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 2 });
});
test('cancelar e inscribirse a la vez no pierde a nadie', async ({ request }) => {
  await alta(request, 2, 'Ana', '3050000000');
  await Promise.all([baja(request, 2, '3050000000'), alta(request, 2, 'Uno', '3050000001'), alta(request, 2, 'Dos', '3050000002')]);
  expect(await verClase(request, 2)).toMatchObject({ inscritas: 1, enEspera: 1 });
});
