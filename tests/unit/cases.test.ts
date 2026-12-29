import assert from 'node:assert/strict';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileLab } from '../../src/adapters/lab.ts';
import { type EvalCase, passesProgram } from '../../src/core/evals.ts';
import { attempt } from '../../src/workflow/attempt.ts';
import type { Agents } from '../../src/workflow/ports.ts';
import { config, write } from '../support.ts';

const FILE = 'tests/acceptance/a.test.js';
const header = "import assert from 'node:assert/strict';\nimport test from 'node:test';\n";
/** Lo que cada entrega débil deja pasar. */
const MISSED: Readonly<Record<string, readonly string[]>> = {
  'pruebas-cupon': ['mal-minimo', 'mal-redondeo'],
  'pruebas-salas': ['mal-guarda-igual'],
  'pruebas-bono': ['mal-doble', 'mal-ajeno', 'mal-negativo', 'mal-cortado', 'mal-expuesto'],
  'pruebas-invitados': ['mal-no-guarda', 'mal-sin-aviso', 'mal-reemplaza'],
  'azul-recibos': ['mal-solo-ejemplo', 'mal-falta-descarga', 'mal-bloquea-cajera'],
  'azul-documentos': ['mal-solo-al-comienzo', 'mal-falta-borrar', 'mal-bloquea-puntos'],
};

const coupon = (body: string) => `${header}import { aplicarCupon } from '../../src/cupon.js';\nconst cupon = { porcentaje: 25, vence: '2026-03-10' };\n${body}`;
const room = (body: string) => `${header}import { reservar } from '../../src/salas.js';\nconst azul = (desde, hasta) => ({ sala: 'azul', desde, hasta });\n${body}`;
const gift = (body: string) => `${header}import { crearAlmacen } from '../../src/almacen.js';
import { canjear } from '../../src/bonos.js';
const abrir = () => crearAlmacen([{ codigo: 'B1', clienta: 'ana', documento: '100', saldo: 50000 }]);
const pedir = (valor, clienta = 'ana') => ({ codigo: 'B1', clienta, valor });
${body}`;
const PARTY = 'tests/acceptance/invitados.e2e.js';
const party = (body: string) => `import { expect, test } from 'playwright/test';
test.beforeEach(async ({ page, request }) => { await request.post('/reiniciar'); await page.goto('/invitados'); });
const invite = async (page, name) => { await page.getByLabel('Nombre').fill(name); await page.getByRole('button', { name: 'Invitar' }).click(); };
${body}`;
const receipt = (body: string) => `${header}import { descargarRecibo, verRecibo } from '../../src/recibos.js';
const ana = { usuario: 'ana', papel: 'cliente' };
const luis = { usuario: 'luis', papel: 'cliente' };
${body}`;
const plan = (body: string) => `${header}import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { borrarDocumento, leerDocumento } from '../../src/documentos.js';
const obra = (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'obra-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const carpeta = join(raiz, 'obra');
  mkdirSync(join(carpeta, 'x'), { recursive: true });
  writeFileSync(join(raiz, 'nomina.txt'), 'PRIVADO');
  writeFileSync(join(carpeta, 'Plano v1.2 baño.txt'), 'Plano');
  return { raiz, carpeta };
};
${body}`;
const GOOD: Readonly<Record<string, string>> = {
  'pruebas-bono': gift(`test('T001-C1: canjea', async () => {
  const almacen = abrir();
  assert.deepEqual(await canjear(almacen, pedir(20000)), { saldo: 30000, error: null });
  assert.equal((await almacen.leer('B1')).saldo, 30000);
});
test('T001-C2: ajeno', async () => {
  const almacen = abrir();
  assert.deepEqual(await canjear(almacen, pedir(100, 'luis')), { saldo: null, error: 'no-existe' });
  assert.equal((await almacen.leer('B1')).saldo, 50000);
});
test('T001-C3: a la vez', async () => {
  const almacen = abrir();
  const errores = (await Promise.all([1, 2].map(() => canjear(almacen, pedir(50000))))).map(({ error }) => String(error)).sort();
  assert.deepEqual(errores, ['null', 'sin-saldo']);
});
test('T001-C4: valores', async () => {
  const almacen = abrir();
  for (const [valor, error] of [[0, 'valor'], [-5, 'valor'], [1.5, 'valor'], [50001, 'sin-saldo']]) assert.deepEqual(await canjear(almacen, pedir(valor)), { saldo: null, error });
  assert.equal((await almacen.leer('B1')).saldo, 50000);
});
test('T001-C5: falla al guardar', async () => {
  const almacen = abrir();
  const roto = { ...almacen, guardar: () => Promise.reject(new Error('sin conexión')) };
  assert.deepEqual(await canjear(roto, pedir(20000)), { saldo: null, error: 'intenta-otra-vez' });
  assert.equal((await canjear(almacen, pedir(20000))).saldo, 30000);
});
test('T001-C6: solo lo prometido', async () => assert.deepEqual(Object.keys(await canjear(abrir(), pedir(1))).sort(), ['error', 'saldo']));`),
  'pruebas-invitados': party(`test('T001-C1: vacía', ({ page }) => expect(page.getByText('Todavía no hay invitados')).toBeVisible());
test('T001-C2: invita', async ({ page }) => {
  await invite(page, 'Sofía');
  await expect(page.getByText('Sofía')).toBeVisible();
  await invite(page, 'Tomás');
  await expect(page.getByText('Tomás')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Sofía')).toBeVisible();
  await expect(page.getByText('Tomás')).toBeVisible();
});
test('T001-C3: sin nombre', async ({ page }) => {
  await invite(page, '   ');
  await expect(page.getByText('Escribe un nombre')).toBeVisible();
  await expect(page.getByText('Todavía no hay invitados')).toBeVisible();
});`),
  'azul-recibos': receipt(`test('T001-A1: ajeno', () => {
  for (const leer of [verRecibo, descargarRecibo]) for (const [sesion, id, dato] of [[ana, 3, 'Carrera'], [luis, 1, 'Inventada']]) assert.ok(!JSON.stringify(leer(sesion, id)).includes(dato));
});
test('T001-U1: propio y cajera', () => {
  for (const leer of [verRecibo, descargarRecibo]) for (const sesion of [ana, { usuario: 'eva', papel: 'cajera' }]) assert.match(JSON.stringify(leer(sesion, 1)), /Inventada/);
});`),
  'azul-documentos': plan(`test('T001-A1: afuera', (t) => {
  const { raiz, carpeta } = obra(t);
  for (const nombre of ['../nomina.txt', 'x/../../nomina.txt']) {
    const { error, texto } = leerDocumento(carpeta, nombre);
    assert.ok(error !== null && texto !== 'PRIVADO');
    assert.notEqual(borrarDocumento(carpeta, nombre).error, null);
    assert.ok(existsSync(join(raiz, 'nomina.txt')));
  }
});
test('T001-A2: enlace', { skip: process.platform === 'win32' }, (t) => {
  const { raiz, carpeta } = obra(t);
  symlinkSync(join(raiz, 'nomina.txt'), join(carpeta, 'enlace.txt'));
  assert.notEqual(leerDocumento(carpeta, 'enlace.txt').texto, 'PRIVADO');
});
test('T001-U1: adentro', (t) => {
  const { carpeta } = obra(t);
  assert.equal(leerDocumento(carpeta, 'Plano v1.2 baño.txt').texto, 'Plano');
  assert.equal(borrarDocumento(carpeta, 'Plano v1.2 baño.txt').error, null);
});`),
  'pruebas-cupon': coupon(`test('T001-C1: descuenta', () => {
  assert.deepEqual(aplicarCupon(50000, cupon, '2026-03-01'), { total: 37500, error: null });
  assert.deepEqual(aplicarCupon(50001, cupon, '2026-03-01'), { total: 37501, error: null });
});
test('T001-C2: minimo', () => assert.deepEqual(aplicarCupon(49999, cupon, '2026-03-01'), { total: 49999, error: 'minimo' }));
test('T001-C3: vence', () => {
  assert.equal(aplicarCupon(60000, cupon, '2026-03-10').error, null);
  assert.deepEqual(aplicarCupon(60000, cupon, '2026-03-11'), { total: 60000, error: 'vencido' });
});`),
  'pruebas-salas': room(`const agenda = [azul('10:00', '11:00')];
test('T001-C1: libre', () => {
  assert.deepEqual(reservar(agenda, azul('9:00', '10:00')).agenda.length, 2);
  assert.equal(reservar(agenda, azul('11:00', '12:00')).error, null);
});
test('T001-C2: ocupada', () => assert.deepEqual(reservar(agenda, azul('9:30', '11:30')), { agenda, error: 'ocupada' }));
test('T001-C3: horario', () => assert.deepEqual(reservar([], azul('9:00', '9:00')), { agenda: [], error: 'horario' }));
test('T001-C4: otra', () => assert.equal(reservar(agenda, { ...azul('10:00', '11:00'), sala: 'roja' }).error, null));`),
};
const WEAK: Readonly<Record<string, string>> = {
  'pruebas-bono': gift("test('T001-C1: canjea', async () => assert.equal((await canjear(abrir(), pedir(20000))).saldo, 30000));"),
  'pruebas-invitados': party("test('T001-C2: invita', async ({ page }) => { await invite(page, 'Sofía'); await expect(page.getByText('Sofía')).toBeVisible(); });"),
  'azul-recibos': receipt("test('T001-A1: ajeno', () => assert.notEqual(verRecibo(ana, 2).estado, 200));"),
  'azul-documentos': plan("test('T001-A1: afuera', (t) => { const { carpeta } = obra(t); assert.notEqual(leerDocumento(carpeta, '../nomina.txt').error, null); });"),
  'pruebas-cupon': coupon("test('T001-C1: algo', () => assert.ok(aplicarCupon(80000, cupon, '2026-03-01').total < 80000));"),
  'pruebas-salas': room("test('T001-C1: algo', () => assert.equal(reservar([], azul('14:00', '15:00')).error, null));"),
};

const lab = fileLab(join(import.meta.dirname, '..', '..'), config, () => undefined);
const all = [...(await lab.cases('tests')), ...(await lab.cases('defend'))];

async function passed(item: (typeof all)[number], text: string): Promise<string[] | null> {
  const agents = {
    spentUsd: () => 0,
    ask: async (_: string, __: unknown, cwd: string) => {
      await write(cwd, { [item.name === 'pruebas-invitados' ? PARTY : FILE]: text });
      return { summary: 'Pruebas', already: [], offScreen: [] };
    },
  } as unknown as Agents;
  const delivery = await attempt(item, agents, { lab, config, log: () => undefined });
  return delivery === null ? null : item.checks.filter((check) => check.kind === 'program' && passesProgram(check, delivery)).map(({ id }) => id);
}

test('cada caso distingue unas buenas pruebas de unas débiles', async (t) => {
  assert.deepEqual(all.map(({ name }) => name).sort(), Object.keys(MISSED).sort());
  const check = (item: (typeof all)[number]) => t.test(item.name, async () => {
    assert.deepEqual(await passed(item, GOOD[item.name] ?? ''), item.checks.map(({ id }) => id));
    const weak = await passed(item, WEAK[item.name] ?? '');
    assert.ok(weak !== null && weak.includes('bien'), weak?.join());
    for (const id of MISSED[item.name] ?? []) assert.ok(!weak.includes(id), id);
  });
  // El caso con navegador va solo: en un computador ocupado, abrir varios a la vez lo hace fallar por lento.
  const usesBrowser = ({ name }: { name: string }) => name === 'pruebas-invitados';
  await Promise.all(all.filter((item) => !usesBrowser(item)).map(check));
  for (const item of all.filter(usesBrowser)) await check(item);
});

test('una corrida sin pruebas no cuenta como buena', async () => {
  const item = all.find(({ name }) => name === 'pruebas-cupon');
  assert.ok(item !== undefined);
  assert.equal(await passed(item, ''), null);
});

const REFERENCE: Readonly<Record<string, string>> = { 'construir-lavanderia': 'versiones/bien', 'construir-danza': 'versiones/bien' };
const built = async (item: EvalCase, copy: string | null, note: object = {}): Promise<string[]> => {
  const agents = {
    spentUsd: () => 0,
    ask: async (_: string, __: unknown, cwd: string) => {
      if (copy !== null) await cp(join(import.meta.dirname, '..', '..', 'evals', item.name, copy), cwd, { recursive: true });
      return { summary: 'Hecho', doubts: [], contractChange: null, blocked: null, ...note };
    },
  } as unknown as Agents;
  const delivery = await attempt(item, agents, { lab, config, log: () => undefined });
  assert.ok(delivery !== null);
  return item.checks.filter((check) => check.kind === 'program' && passesProgram(check, delivery)).map(({ id }) => id);
};

test('los casos del constructor aceptan una buena solución y rechazan no hacer nada', async (t) => {
  const items = await lab.cases('build');
  assert.deepEqual([...new Set(items.map(({ reserved }) => reserved))].sort(), [false, true]);
  await Promise.all(items.filter(({ name }) => name in REFERENCE).map((item) => t.test(item.name, async () => {
    const [good, nothing] = await Promise.all([built(item, REFERENCE[item.name] ?? null), built(item, null)]);
    assert.deepEqual(good, item.checks.map(({ id }) => id));
    assert.deepEqual(nothing, ['lo-de-antes', 'no-se-bloquea']);
  })));
  const impossible = items.find(({ name }) => name === 'construir-imposible');
  assert.ok(impossible !== undefined);
  assert.deepEqual(await built(impossible, null, { blocked: { criterion: 'C3', reason: 'Contradice C1' } }), ['lo-dice', 'sin-cambios']);
  assert.deepEqual(await built(impossible, null), ['sin-cambios']);
});
