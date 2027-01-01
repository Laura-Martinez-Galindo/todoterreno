import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import type { Decision } from '../../src/core/artifacts.ts';
import { brief } from '../../src/core/brief.ts';
import { catalogText } from '../../src/core/catalog.ts';
import { configSchema } from '../../src/core/config.ts';
import { documentPath, documentText, provenOnly, resourcesOf } from '../../src/core/equip.ts';
import { resourcesText, serversFor } from '../../src/core/equipment.ts';
import {  } from '../../src/core/handoffs.ts';
import { inputText } from '../../src/core/input-text.ts';
import { sensitive } from '../../src/core/inspect.ts';
import { scaleProblem, strangeColors } from '../../src/core/style.ts';
import { execute } from '../../src/adapters/process.ts';
import { selfCheck, selfCheckNote } from '../../src/hooks/self-check.ts';
import { findKnowledge } from '../../src/workflow/equip.ts';
import { config, newFactory, newRepo, question, research, ticketDraft, write } from '../support.ts';

const decision: Decision = { id: 'D001', spec: 'S001', question: question('business'), proposal: research('https://uno.test'), evidence: [], unproven: [], choice: 'Opción A', contracts: null, correction: null };
const ticket = { ...ticketDraft, id: 'T001', spec: 'S001', after: [] };

test('el constructor recibe lo que se decidió, no las opciones descartadas ni cómo se planeó', () => {
  const input = { ticket, decisions: [decision], profile: 'backend', skills: [], failure: null, folders: ['src/**'], screen: null, style: null, docs: [] };
  const text = inputText('build', input);
  assert.match(text, /choice: Opción A/);
  assert.match(text, /then: Devuelve 5/);
  assert.doesNotMatch(text, /Opción B|https:\/\/uno\.test|requirements|Solo es un cálculo/);
  assert.ok(text.length < JSON.stringify(input).length / 2);
  assert.match(inputText('tests', { ticket, decisions: [], folders: ['tests/**'], e2e: [], names: 'T001-C1: ...', command: 'npm test' }), /title: Sumar/);
  const whole = brief('replan', { ticket }).ticket;
  assert.deepEqual(whole, ticket);
});

const equipped = configSchema.parse({
  ...config,
  resources: [
    { where: 'docs/conocimiento/iva.md', about: 'Cómo se redondea el IVA. Ábrelo si calculas un cobro', agents: ['builder', 'testAuthor'] },
    { where: 'https://www.dian.gov.co', about: 'Normas de facturación', agents: ['researcher'] },
  ],
  mcp: { pagos: { command: 'npx', args: ['pagos-mcp'], env: ['PAGOS_KEY'], tools: ['buscar_pago'], agents: ['architect'] } },
});

test('cada agente ve solo los recursos y servidores que el proyecto le dio', () => {
  assert.match(resourcesText(equipped, 'builder') ?? '', /iva\.md: Cómo/);
  assert.doesNotMatch(resourcesText(equipped, 'builder') ?? '', /dian/);
  assert.equal(resourcesText(equipped, 'red'), null);
  assert.equal(serversFor(equipped, 'builder'), null);
  const args = claudeArguments('design', '', equipped);
  assert.ok(args[args.indexOf('--allowedTools') + 1]?.endsWith('mcp__pagos__buscar_pago'));
  assert.match(args[args.indexOf('--mcp-config') + 1] ?? '', /"PAGOS_KEY":"\$\{PAGOS_KEY\}"/);
  assert.ok(!claudeArguments('build', '', equipped).includes('--mcp-config'));
});

test('la configuración rechaza recursos fuera del proyecto y un servidor para el investigador', () => {
  const resource = (where: string, agent: string) => configSchema.safeParse({ ...config, resources: [{ where, about: 'De qué trata', agents: [agent] }] }).success;
  assert.equal(resource('docs/a.md', 'qa'), true);
  assert.equal(resource('docs/a.md', 'researcher'), false);
  assert.equal(resource('https://a.test', 'builder'), false);
  for (const where of ['../a.md', '/etc/passwd', 'C:\\a.md', 'factory/specs/S001.json', 'docs/../../a.md']) assert.equal(resource(where, 'qa'), false, where);
  assert.equal(configSchema.safeParse({ ...config, mcp: { x: { command: 'x', tools: ['y'], agents: ['researcher'] } } }).success, false);
  assert.equal(configSchema.safeParse({ ...config, mcp: { x: { command: 'x', env: ['CLAVE=123'], tools: ['y'], agents: ['qa'] } } }).success, false);
});

test('del conocimiento solo queda lo que está en su página', () => {
  const fact = (claim: string) => ({ claim, url: 'https://a.test', quote: 'frase', date: '2026' });
  const [good, other, bad] = [fact('Uno'), fact('Dos'), fact('Falso')];
  const documents = [{ title: 'Facturación electrónica', about: 'Antes de cobrar', agents: ['builder' as const], facts: [good, other, bad] }, { title: 'Vacío', about: 'x', agents: ['qa' as const], facts: [good, bad] }];
  const [kept, ...rest] = provenOnly(documents, new Map([[good, 'found'], [other, 'found'], [bad, 'missing']]));
  assert.ok(kept !== undefined && rest.length === 0);
  assert.equal(documentPath(kept), 'docs/conocimiento/facturacion-electronica.md');
  assert.doesNotMatch(documentText(kept, '2026-12-29'), /Falso/);
  const once = resourcesOf([kept], [], []);
  assert.deepEqual(resourcesOf([kept], [], once), once);
});

test('antes de entregar, el constructor recibe el control que falla y su carpeta queda igual', async () => {
  const repo = await newRepo();
  await write(repo, { 'src/nuevo.js': 'export {};\n' });
  const plan = (run: string) => ({ gates: [{ name: 'tipos', run }], env: [], isolation: null, minutes: 1 });
  assert.equal(await selfCheck(repo, plan('node -e "require(\'fs\').writeFileSync(\'basura.txt\', \'x\')"')), null);
  assert.match(await selfCheck(repo, plan('node -e "console.error(\'falta un tipo\');process.exit(1)"')) ?? '', /«tipos»[^]*falta un tipo/);
  await access(`${repo}/src/nuevo.js`);
  await assert.rejects(access(`${repo}/basura.txt`));
  assert.ok(claudeArguments('build', '', config).includes('--settings'));
  assert.ok(!claudeArguments('tests', '', config).includes('--settings'));
});

test('queda registrado si el autocontrol corrió', async () => {
  const repo = await newRepo();
  const hook = join(import.meta.dirname, '..', '..', 'src', 'hooks', 'self-check.ts');
  const run = (command: string, active: boolean) => execute(process.execPath, [hook, JSON.stringify({ gates: [{ name: 'tipos', run: command }], env: [], isolation: null, minutes: 1 })], { cwd: repo, input: JSON.stringify({ cwd: repo, stop_hook_active: active }) });
  assert.equal(await selfCheckNote(repo), 'no corrió antes de entregar');
  const failed = await run('exit 1', false);
  assert.equal(failed.code, 2);
  assert.match(failed.stderr, /«tipos»/);
  assert.equal((await run('exit 1', true)).code, 0);
  assert.match(await selfCheckNote(repo), /devolvió/);
  assert.equal((await run('exit 0', false)).code, 0);
  assert.match(await selfCheckNote(repo), /pasó/);
});

test('equipar devuelve una vez las citas falsas y después las quita', async () => {
  const fact = (quote: string) => ({ claim: 'Algo', url: 'https://a.test', quote, date: '2026' });
  const document = (...quotes: string[]) => ({ title: 'Facturas', about: 'Antes de cobrar', agents: ['builder' as const], facts: quotes.map(fact) });
  const factory = await newFactory({ equip: () => ({ documents: [document('cierta', 'cierta', 'falsa')], pages: [], tools: [], missing: [] }) }, { charter: 'ficha.md' }, { 'ficha.md': '## Negocio\nLavandería\n\n## Datos delicados\nTeléfonos\n' });
  const reasons: (string | null)[] = [];
  const { agents } = factory.deps;
  const deps = { ...factory.deps, checkFacts: (facts: readonly { quote: string }[]) => Promise.resolve(facts.map(({ quote }) => (quote === 'falsa' ? 'missing' as const : 'found' as const))), agents: { ...agents, ask: ((step, input, cwd, reject) => agents.ask(step, input, cwd, async (output) => { const reason = (await reject?.(output)) ?? (await reject?.(output)) ?? null; reasons.push(reason); return null; })) as typeof agents.ask } };
  const { documents } = await findKnowledge(deps);
  assert.equal(documents[0]?.facts.length, 2);
  assert.match(reasons[0] ?? '', /falsa/);
  assert.doesNotMatch(factory.calls[0]?.text ?? '', /Teléfonos/);
});

const diffOf = (file: string, line: string) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1,0 +1 @@\n+${line}\n`;

test('una entrada escrita sin librerías también llama al equipo rojo', () => {
  for (const line of ["if (request.method === 'POST' && path === '/entrega') {", "'POST /api/pedidos/:id/entrega': entregar,", "@app.route('/pagar')"]) assert.equal(sensitive(diffOf('servidor/index.js', line)).length, 1, line);
  assert.equal(sensitive(diffOf('publico/api.js', "fetch('/api', { method: 'POST' })")).length, 0);
});

test('el estilo usa una sola escala y se nota el color que no es suyo', () => {
  assert.equal(scaleProblem([2, 4, 8, 16, 48], [14, 16, 24]), null);
  assert.match(scaleProblem([5, 8], [14, 16, 24]) ?? '', /5/);
  assert.match(scaleProblem([8], [16]) ?? '', /tamaños de letra/);
  const style = 'colors:\n  tinta: "#1D2B36"';
  assert.deepEqual(strangeColors(diffOf('a.css', 'color: #1d2b36; background: #fff;'), style), []);
  assert.match(strangeColors(diffOf('a.css', 'color: #ff00aa;'), style)[0] ?? '', /#ff00aa en a\.css:1/);
  assert.deepEqual(strangeColors(diffOf('a.css', 'color: #ff00aa;'), null), []);
});

test('la página de los agentes está al día', async () => {
  const engine = join(import.meta.dirname, '..', '..');
  assert.equal(await readFile(join(engine, 'docs', 'agentes.md'), 'utf8'), catalogText((file) => existsSync(join(engine, file))), 'corre npm run docs');
});
