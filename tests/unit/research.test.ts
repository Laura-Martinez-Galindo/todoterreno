import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { fileLab } from '../../src/adapters/lab.ts';
import { checkFacts, type Get } from '../../src/adapters/links.ts';
import { judged } from '../../src/core/evals.ts';
import { findMissing } from '../../src/core/detector.ts';
import { decisionText } from '../../src/core/present.ts';
import { quoteFound, researchProblem } from '../../src/core/sources.ts';
import { asking, config, newFactory, research } from '../support.ts';

const filler = '<p>Texto de relleno para que la página tenga contenido.</p>'.repeat(20);
const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(`${body}${filler}`, { status, headers: { 'content-type': 'text/html', ...headers } });
const PAGES: Readonly<Record<string, () => Response>> = {
  'https://a.test/bien': () => html('<style>.x{}</style><p>Las claves <b>no&nbsp;deben</b> vencerse &#8220;por calendario&#8221;.</p>'),
  'https://a.test/salta': () => new Response(null, { status: 302, headers: { location: '/bien' } }),
  'https://a.test/adentro': () => new Response(null, { status: 302, headers: { location: 'https://192.168.0.1/' } }),
  'https://a.test/nada': () => html('', 404),
  'https://a.test/sesion': () => html('', 403),
  'https://a.test/doc.pdf': () => html('', 200, { 'content-type': 'application/pdf' }),
  'https://a.test/vacia': () => new Response('<div id="app"></div>', { headers: { 'content-type': 'text/html' } }),
};
const asked: string[] = [];
const open: Get = (url) => {
  asked.push(url);
  if (url.endsWith('/lenta')) return Promise.reject(new DOMException('tarde', 'TimeoutError'));
  if (url.endsWith('/inventada')) return Promise.reject(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }));
  return Promise.resolve(PAGES[url]?.() ?? html('', 404));
};
const quote = 'Las claves no deben vencerse "por calendario"';

test('el programa abre cada página y busca la frase', async () => {
  const urls = ['bien', 'salta', 'nada', 'sesion', 'doc.pdf', 'vacia', 'adentro', 'lenta', 'inventada'].map((name) => ({ url: `https://a.test/${name}`, quote }));
  assert.deepEqual(await checkFacts(urls, open), ['found', 'found', 'broken', 'closed', 'closed', 'closed', 'broken', 'closed', 'broken']);
  assert.deepEqual(await checkFacts([{ url: 'https://a.test/bien', quote: 'Las claves deben vencerse cada mes' }], open), ['missing']);
  assert.deepEqual(await checkFacts([{ url: 'https://localhost/x', quote }], open), ['broken']);
  assert.ok(!asked.some((url) => /192|localhost/.test(url)), 'nunca consulta la red local');
});

test('una frase corta o a medias no demuestra nada, y las partes separadas sí', () => {
  assert.equal(quoteFound('no', 'esto no'), false);
  assert.equal(quoteFound('Una frase larga … con otra parte', 'Una frase larga, sin más, con otra parte'), true);
  assert.equal(quoteFound('Una frase larga … con algo inventado', 'Una frase larga, sin más, con otra parte'), false);
});

test('sin algo en contra, o con un solo sitio, la investigación se devuelve', () => {
  const { options } = research('https://a.test/');
  assert.equal(researchProblem(options), null);
  assert.match(researchProblem(options.map((option) => ({ ...option, facts: option.facts.slice(0, 1) }))) ?? '', /en contra/);
  assert.match(researchProblem(options.map((option) => ({ ...option, facts: option.facts.map((fact) => ({ ...fact, url: 'https://www.a.test/' })) }))) ?? '', /mismo sitio/);
});

test('la persona ve qué frase no se pudo comprobar', async () => {
  const factory = await newFactory({ spec: asking('business'), research: () => research('https://a.test/cerrado') });
  await factory.request();
  await factory.advance();
  const state = await factory.deps.store.state(config);
  const pending = findMissing(state).person[0];
  assert.ok(pending !== undefined);
  assert.match(decisionText(state, pending.action, []), /A favor: Sirve[^]*ábrela tú[^]*En contra: Sirve/);
});

test('una frase que no está se devuelve al investigador con la dirección', async () => {
  const factory = await newFactory({ spec: asking('business'), research: () => research('https://a.test/roto') });
  await factory.request();
  await assert.rejects(factory.advance(), /a\.test\/roto no abre/);
});

test('los casos del investigador tienen una idea falsa o un consejo viejo, y un evaluador calibrado', async () => {
  const items = await fileLab(join(import.meta.dirname, '..', '..'), config, () => undefined).cases('research');
  assert.deepEqual(items.map(({ reserved }) => reserved).sort(), [false, true]);
  for (const item of items) for (const { id } of judged(item)) assert.deepEqual(item.samples.map(({ answers }) => answers[id]).sort(), ['no', 'yes']);
});
