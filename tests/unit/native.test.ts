import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { freePort } from '../../src/adapters/launch.ts';
import { openAny } from '../../src/adapters/open.ts';
import { git } from '../../src/adapters/git.ts';
import { itemsOf, ownCrashes, screenText, typed } from '../../src/core/android-screen.ts';
import { anyAppSchema } from '../../src/core/apps.ts';
import { configSchema } from '../../src/core/config.ts';
import { prepareConfig } from '../../src/core/prepare.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { foundIn, nodeIn } from '../found.ts';
import { handsOf, press } from '../mcp.ts';
import { newRepo, ticketDraft } from '../support.ts';

const bare = { isolation: null, env: [] };
const told = { business: 'x', size: '', delicate: '', rules: '', pulls: false, url: '' };

test('QA usa un programa de consola sin poder correr otra cosa, y la copia queda como estaba', async () => {
  const code = "import { writeFileSync } from 'node:fs'; const [, , name = ''] = process.argv; writeFileSync('salida.txt', name); if (name === '') { console.error('falta el nombre'); process.exit(3); } process.stdin.on('data', (text) => console.log('entrada', String(text))); console.log('hola', name);";
  const repo = await newRepo({ 'cli.js': code });
  const opened = await openAny(anyAppSchema.parse({ kind: 'consola', run: 'node cli.js' }), repo, join(repo, '..', 'evidencia-consola'), bare);
  assert.ok('url' in opened);
  const hands = await handsOf(opened.browser);
  assert.deepEqual(await hands.tools(), ['correr']);
  assert.match(await hands.use('correr', { argumentos: ['Iván & node -e "1"'], entrada: 'dato' }), /corrida-1\.txt[^]*salida: 0[^]*hola Iván & node -e "1"[^]*entrada dato/);
  assert.match(await hands.use('correr'), /salida: 3[^]*falta el nombre/);
  assert.match(await hands.use('correr', { programa: 'rm' }), /^Error/);
  hands.close();
  assert.deepEqual((await opened.screenshots()).sort(), ['corrida-1.txt', 'corrida-2.txt']);
  await opened.close();
  assert.equal(await git(repo, 'status', '--porcelain'), '');
});

/** Una página que se deja controlar por el puerto de depuración, igual que la ventana de Electron. */
test('QA usa una ventana de escritorio con las mismas manos que una página', async () => {
  const port = await freePort();
  const page = '<h1>Pedidos</h1><button onclick="document.querySelector(`h1`).textContent=`Guardado`">Guardar</button>';
  const library = pathToFileURL(createRequire(import.meta.url).resolve('playwright')).href;
  const code = `import playwright from '${library}'; const window = await playwright.chromium.launchPersistentContext('', { channel: 'chrome', args: ['--remote-debugging-port=${port}'] }); await window.pages()[0].setContent(${JSON.stringify(page)}); setInterval(() => {}, 1000);`;
  const repo = await newRepo({ 'ventana.js': code });
  const opened = await openAny(anyAppSchema.parse({ kind: 'escritorio', start: 'node ventana.js', port }), repo, join(repo, 'evidencia'), bare);
  assert.ok('url' in opened, JSON.stringify(opened));
  const hands = await handsOf(opened.browser);
  try {
    await press(hands, 'Guardar');
    assert.match(await hands.use('browser_snapshot'), /Guardado/);
    assert.ok(opened.browser.tools.every((tool) => !/navigate$|tabs|evaluate/.test(tool)));
    await hands.use('browser_take_screenshot');
    assert.ok((await opened.screenshots()).some((name) => name.endsWith('.png')));
  } finally {
    hands.close();
    await opened.close();
  }
});

const SCREEN = '<hierarchy rotation="0"><node index="0" text="" class="android.widget.FrameLayout" package="co.x" bounds="[0,0][1080,2400]"><node text="Pedidos &amp; envíos" class="android.widget.TextView" bounds="[40,100][600,180]" /><node text="" content-desc="Guardar" class="android.widget.Button" clickable="true" enabled="false" bounds="[40,300][440,460]" /><node text="" class="android.widget.ImageView" clickable="true" bounds="[900,100][940,140]" /></node></hierarchy>';
test('la pantalla del celular sale en palabras, con lo que es muy pequeño o no tiene nombre', () => {
  const items = itemsOf(SCREEN);
  assert.deepEqual(items.map(({ text, x, y }) => [text, x, y]), [['Pedidos & envíos', 320, 140], ['Guardar', 240, 380], ['', 920, 120]]);
  const text = screenText(items, 420);
  assert.match(text, /1\. TextView «Pedidos & envíos»\n2\. Button «Guardar» \(se toca, apagado\)\n3\. ImageView \(se toca\), mide 15×15 puntos: menos de 48, sin nombre/);
  const crash = (app: string): string => `01-01 E AndroidRuntime: FATAL EXCEPTION: main\n01-01 E AndroidRuntime: Process: ${app}, PID: 1\n01-01 E AndroidRuntime: java.lang.Error: ${app} malo\n`;
  assert.equal(ownCrashes(`${crash('com.otra')}${crash('co.x')}`, 'co.x'), crash('co.x').trim());
  assert.equal(ownCrashes(crash('com.otra'), 'co.x'), '');
  assert.deepEqual([typed("a b'; reboot"), typed('ñ')], ["'a%sb'\\'';%sreboot'", null]);
});

test('preparar reconoce celular y escritorio, y cada agente recibe solo la guía que le toca', async () => {
  const flutter = 'name: x\ndependencies:\n  flutter:\n    sdk: flutter\n';
  const phone = configSchema.parse(prepareConfig(foundIn({ 'pubspec.yaml': flutter, 'android/app/build.gradle.kts': 'android { defaultConfig { applicationId = "co.flor.app" } }' }), told).config);
  assert.partialDeepStrictEqual(phone, { platform: 'celular', app: { kind: 'android', package: 'co.flor.app', build: 'flutter build apk --debug' }, profiles: { frontend: { skills: ['factory:movil'] } } });
  const desk = configSchema.parse(prepareConfig(nodeIn({ scripts: { test: 'vitest run' }, devDependencies: { electron: '40', vitest: '4' } }), told).config);
  assert.partialDeepStrictEqual(desk, { platform: 'escritorio', app: { kind: 'escritorio', port: 9333 }, profiles: { backend: { skills: ['factory:escritorio'] } } });
  const ticket = { ...ticketDraft, profiles: ['frontend'] };
  assert.deepEqual(skillsOf('tests', { ticket, platform: 'celular' }), ['diseno-de-pruebas', 'pruebas-de-celular']);
  assert.deepEqual(['celular: x', 'consola: x', 'escritorio: x'].map((app) => skillsOf('verify', { app })[1]), ['explorar-celular', 'explorar-consola', 'explorar-app']);
  const skills = await readdir(join(import.meta.dirname, '..', '..', 'skills'));
  for (const name of ['movil', 'escritorio', 'consola', 'pruebas-de-celular', 'explorar-celular', 'explorar-consola']) assert.ok(skills.includes(`${name}.md`));
});
