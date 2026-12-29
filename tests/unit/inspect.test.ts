import assert from 'node:assert/strict';
import test from 'node:test';
import { delicateTopics, notices, secretsIn, sensitive, weakTests } from '../../src/core/inspect.ts';
import { newFactory, RIGHT, ticketDraft, untilBuilt, write } from '../support.ts';

const patch = (file: string, added: readonly string[], removed: readonly string[] = []) =>
  [`diff --git a/${file} b/${file}`, 'index 1..2 100644', `--- a/${file}`, `+++ b/${file}`, '@@ -1,1 +1,9 @@', ...removed.map((line) => `-${line}`), ...added.map((line) => `+${line}`)].join('\n');
const token = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ iss: 'x', role })).toString('base64url')}.firma`;
const count = (find: (diff: string) => string[], file: string, lines: readonly string[]) => lines.map((line) => find(patch(file, [line])).length);

test('encuentra claves sin repetir su valor y deja pasar las públicas', () => {
  const key = ['sk', 'live', 'a1'.repeat(12)].join('_');
  const found = secretsIn(patch('src/a.js', ['const a = 1;', `const k = '${key}';`]));
  assert.deepEqual(found, ['src/a.js:2 (clave de pagos)']);
  assert.deepEqual(count(secretsIn, '.env', [`K=${token('service_role')}`, `K=${token('anon')}`]), [1, 0]);
  const database = (host: string, password: string) => `URL=postgres:${'/'.repeat(2)}app:${password}@${host}/db`;
  assert.deepEqual(count(secretsIn, 'a.env', [database('db.example.com', 'q8wert55'), database('localhost', 'q8wert55'), database('db.example.com', '${PASS}'), '-----BEGIN RSA ' + 'PRIVATE KEY-----', 'KEY=process.env.KEY']), [1, 0, 0, 1, 0]);
  assert.deepEqual(secretsIn(patch('src/a.js', [], [`const k = '${key}';`])), []);
});

test('rechaza pruebas que no comprueban o dependen de la suerte', () => {
  const bad = ["test.only('a', f);", "  it.skip('a', f);", 'await page.waitForTimeout(500);', 'await new Promise((resolve) => setTimeout(resolve, 50));', 'const n = Math.random();', 'expect(true).toBe(true);', 'assert.equal(0, 0);'];
  assert.deepEqual(count(weakTests, 'tests/a.test.js', bad), bad.map(() => 1));
  const good = ["test('a', f);", 'assert.equal(total, 0);', 'assert.equal(10, 1);', 'expect(value).toBe(true);', 'expect(items).toHaveLength(1);', 'assert.ok(ready);', 'clock.setTimeout(500);'];
  assert.deepEqual(count(weakTests, 'tests/a.test.js', good), good.map(() => 0));
  assert.deepEqual(count(weakTests, 'src/a.js', bad), bad.map(() => 0));
});

test('reconoce las partes delicadas y no se alarma con código normal', () => {
  const risky = ["app.post('/pedidos', crear);", 'export async function GET(request) {', 'create policy "ver" on pedidos', '<div dangerouslySetInnerHTML={x} />', 'const q = `select * from t where id = ${id}`;', "headers: { 'access-control-allow-origin': '*' }", 'exec(command);'];
  assert.deepEqual(count(sensitive, 'src/a.ts', risky), risky.map(() => 1));
  const plain = ['const match = /a/.exec(text);', 'map.get(key);', 'const total = a + b;', "'Selecciona ' + name", 'git(`update-ref ${name}`);', '// guarda la sesión'];
  assert.deepEqual(count(sensitive, 'src/a.ts', plain), plain.map(() => 0));
  assert.deepEqual(count(sensitive, 'tests/a.test.ts', risky), risky.map(() => 0));
});

test('avisa dependencias nuevas y pruebas quitadas', () => {
  const json = patch('package.json', ['  "version": "2.0.0",', '    "left-pad": "^1.0.0",', '    "zod": "^4.1.0"'], ['  "version": "1.0.0",', '    "zod": "^4.0.0"']);
  const tests = patch('tests/a.test.js', ["test('b', f);"], ["test('a', f);", "test('b', f);"]);
  const found = notices(`${json}\n${tests}`);
  assert.equal(found.length, 2);
  assert.match(found[0] ?? '', /: left-pad\. /);
  assert.match(found[1] ?? '', /quita 1 prueba/);
  const deleted = ['diff --git a/tests/a.test.js b/tests/a.test.js', 'deleted file mode 100644', '--- a/tests/a.test.js', '+++ /dev/null', '@@ -1,2 +0,0 @@', "-test('a', f);", "-test('b', f);"].join('\n');
  assert.match(notices(deleted)[0] ?? '', /quita 2 prueba/);
});

const summary = { summary: 'Hecho', doubts: [], contractChange: null, blocked: null };

test('una clave no llega a QA: vuelve al constructor', async () => {
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': call === 0 ? `const key = 'ghp_${'a1'.repeat(18)}';\n${RIGHT}` : RIGHT });
      return summary;
    },
  });
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready');
  assert.match(run.failures[0]?.detail ?? '', /src\/sum\.js:1 \(clave de GitHub\)/);
  assert.equal(factory.calls.filter(({ step }) => step === 'verify').length, 1);
});

test('una línea delicada llama al equipo rojo, y la persona la ve', async () => {
  const factory = await newFactory({
    build: async (_, cwd) => {
      await write(cwd, { 'src/sum.js': `${RIGHT}export const show = (node, text) => { node.innerHTML = text; };\n` });
      return summary;
    },
  });
  await untilBuilt(factory);
  assert.deepEqual((await factory.ticket()).run.sensitive, ['src/sum.js:2 muestra HTML sin limpiar']);
  assert.match(factory.calls.find(({ step }) => step === 'audit')?.text ?? '', /src\/sum\.js:2 muestra HTML/);
  assert.match(factory.calls.find(({ step }) => step === 'verify')?.text ?? '', /Partes delicadas para la seguridad/);
});

test('un resultado que cambia solo se devuelve como inestable', async () => {
  // Pasa la primera vez en cada carpeta y falla las siguientes.
  const lucky = `import { existsSync, writeFileSync } from 'node:fs';\n${RIGHT.replace('a + b', "{ const seen = existsSync('visto.log'); writeFileSync('visto.log', ''); return seen ? 0 : a + b; }")}`;
  const factory = await newFactory(
    {
      build: async (_, cwd, call) => {
        await write(cwd, { 'src/sum.js': call === 0 ? lucky : RIGHT });
        return summary;
      },
    },
    { gates: [{ name: 'nada', run: 'node --version' }] },
    { '.gitignore': '*.log\n' },
  );
  await untilBuilt(factory);
  assert.equal((await factory.ticket()).run.failures[0]?.source, 'resultado inestable');
});

test('un ticket que mueve dinero o da permisos llama al equipo rojo aunque su código no se delate', async () => {
  const about = (title: string, when = 'Pasa algo'): string[] => delicateTopics({ title, criteria: [{ when, then: 'Listo' }] });
  for (const title of ['Cobrar desde la lista todo lo que falta', 'El cliente pagó dos veces', 'Refund an order']) assert.deepEqual(about(title), ['el ticket mueve dinero'], title);
  assert.deepEqual(about('Ver la agenda', 'Un administrador la abre'), ['el ticket decide quién puede entrar o hacer algo']);
  for (const title of ['Abrir la página de inicio', 'Filtrar pedidos por cliente', 'Quitar la cobija de la lista']) assert.deepEqual(about(title), [], title);
  assert.equal(sensitive(patch('src/a.js', ["const uno = /^POST \\/api\\/pedidos\\/(\\d+)\\/cobro$/.exec(ruta);"])).length, 1);
  assert.equal(sensitive(patch('src/a.js', ["const uno = /^GET \\/api\\/pedidos$/.exec(ruta);"])).length, 0);
  const factory = await newFactory({ tickets: () => ({ tickets: [{ ...ticketDraft, title: 'Cobrar un pedido' }] }) });
  await untilBuilt(factory);
  assert.ok(factory.calls.some(({ step }) => step === 'audit'));
  assert.deepEqual((await factory.ticket()).run.sensitive, ['el ticket mueve dinero']);
});
