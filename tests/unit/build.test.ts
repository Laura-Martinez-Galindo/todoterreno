import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { approved, config, delivery, newFactory, RIGHT, specDraft, testFile, ticketDraft, untilBuilt, write, WRONG } from '../support.ts';

test('de una idea a un cambio integrado, con las decisiones de una persona', async () => {
  const factory = await newFactory();
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.equal(await git(factory.repo, 'show', 'factory/T001:src/sum.js'), RIGHT);
  assert.equal((await git(factory.repo, 'rev-parse', 'main')).trim(), run.base);
  await factory.answer('review-ticket');
  assert.equal(await git(factory.repo, 'show', 'main:src/sum.js'), RIGHT);
  const missing = await factory.advance();
  assert.deepEqual([missing.agent, missing.person], [[], []]);
  assert.equal((await git(factory.repo, 'worktree', 'list')).trim().split('\n').length, 1);
});

test('nada se construye sin aprobación', async () => {
  const factory = await newFactory();
  await factory.request();
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['approve-spec']);
  assert.ok(!factory.calls.some(({ step }) => step === 'build'));
});

test('el constructor no ve las pruebas y QA no ve la nota del constructor', async () => {
  let sawTests = false;
  const factory = await newFactory({
    build: async (_, cwd) => {
      sawTests ||= await access(join(cwd, 'tests/acceptance')).then(() => true, () => false);
      await write(cwd, { 'src/sum.js': RIGHT });
      return { ...delivery, summary: 'EXPLICACION-DEL-CONSTRUCTOR' };
    },
  });
  await untilBuilt(factory);
  assert.equal(sawTests, false);
  const review = factory.calls.find(({ step }) => step === 'verify')?.text ?? '';
  assert.match(review, /T001-C1/);
  assert.doesNotMatch(review, /EXPLICACION/);
});

test('un error puesto a propósito nunca llega a una rama y vuelve al planificador', async () => {
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': `${WRONG}// ${call}\n` });
      return delivery;
    },
    replan: () => ({ ticket: ticketDraftWithout(), question: null }),
  });
  await untilBuilt(factory);
  assert.equal(factory.calls.filter(({ step }) => step === 'build').length, 3);
  assert.equal(factory.calls.filter(({ step }) => step === 'replan').length, 1);
  assert.equal((await git(factory.repo, 'branch', '--list', 'factory/*')).trim(), '');
  assert.deepEqual((await factory.advance()).person.map(({ action }) => action.kind), ['approve-ticket']);
});

function ticketDraftWithout() {
  const { title, problem, requirements, criteria, interfaces, outOfScope, files, profiles, risk } = ticketDraft;
  return { title, problem, requirements, criteria, interfaces, outOfScope, files, profiles, risk };
}

test('el constructor recibe el fallo y lo corrige', async () => {
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': call === 0 ? WRONG : RIGHT });
      return delivery;
    },
  });
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.equal(run.failures.length, 1);
  assert.match(factory.calls.filter(({ step }) => step === 'build')[1]?.text ?? '', /T001-C1: suma/);
});

test('ningún agente sale de sus archivos', async () => {
  const forbidden = ['tests/acceptance/x.test.js', 'tests/lessons/x.test.js', 'src/contracts/a.js', 'src/ui/a.js', 'package.json', 'factory/approvals/T001.json'];
  for (const path of forbidden) {
    const factory = await newFactory({
      build: async (_, cwd) => {
        await write(cwd, { 'src/sum.js': RIGHT, [path]: '{}\n' });
        return delivery;
      },
      replan: ({ reason }) => { throw new Error(reason); },
    });
    await assert.rejects(untilBuilt(factory), /no le corresponden/, path);
  }
});

test('las pruebas deben cubrir cada criterio y fallar antes de construir', async () => {
  const cases = [
    { name: 'otra cosa', body: 'assert.equal(sum(2, 3), 5)', reason: /Falta la prueba del criterio T001-C1/ },
    { name: 'T001-C1: nada', body: '', reason: /no demuestra el cambio/ },
  ];
  for (const { name, body, reason } of cases) {
    const factory = await newFactory({
      tests: async (_, cwd) => {
        const file = body === '' ? `import test from 'node:test';\ntest('${name}', () => {});\n` : testFile(name, body);
        await write(cwd, { 'tests/acceptance/a.test.js': file });
        return { summary: 'Pruebas listas', already: [] };
      },
      replan: (input) => { throw new Error(input.reason); },
    });
    await assert.rejects(untilBuilt(factory), reason);
    assert.ok(!factory.calls.some(({ step }) => step === 'build'));
  }
});

test('si el proyecto ya falla, no se gasta en agentes', async () => {
  const factory = await newFactory({}, { gates: [{ name: 'roto', run: 'node no-existe.js' }] });
  await assert.rejects(untilBuilt(factory), /ya falla sin el cambio/);
  assert.ok(!factory.calls.some(({ step }) => step === 'tests'));
});

test('backend y frontend trabajan separados y su unión se comprueba', async () => {
  const seen: string[] = [];
  const factory = await newFactory({
    tickets: () => ({ tickets: [{ ...ticketDraft, profiles: ['backend', 'frontend'], files: ['src/sum.js', 'src/ui/total.js'] }] }),
    build: async ({ profile, otherProfiles, skills }, cwd) => {
      seen.push(`${profile} con ${otherProfiles.join()} y ${skills.length} skill`);
      await write(cwd, profile === 'backend' ? { 'src/sum.js': RIGHT } : { 'src/ui/total.js': "export { sum as total } from '../sum.js';\n" });
      return { ...delivery, summary: `Parte de ${profile}` };
    },
  });
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.deepEqual(seen.sort(), ['backend con frontend y 1 skill', 'frontend con backend y 1 skill']);
  assert.match(await git(factory.repo, 'ls-tree', '-r', '--name-only', 'factory/T001'), /src\/sum\.js\nsrc\/ui\/total\.js/);
});

test('riesgo alto suma un QA que ataca, y un hueco detiene el cambio', async () => {
  const modes: string[] = [];
  const high = { files: ['src/pagos/cobro.js', 'src/sum.js'] };
  const factory = await newFactory({
    spec: () => ({ ...specDraft, ...high }),
    tickets: () => ({ tickets: [{ ...ticketDraft, ...high }] }),
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': `${RIGHT}// ${call}\n`, 'src/pagos/cobro.js': 'export {};\n' });
      return delivery;
    },
    verify: ({ mode }) => {
      modes.push(mode);
      const finding = { criterion: 'C1', problem: 'Cualquiera puede cobrar', reproduction: 'Llamar sin sesión', screenshots: [] };
      return modes.length === 2 ? { ...approved, findings: [finding] } : approved;
    },
  });
  await untilBuilt(factory);
  assert.deepEqual(modes, ['review', 'attack', 'review', 'attack']);
  assert.deepEqual((await factory.ticket()).run.failures.map(({ source }) => source), ['QA']);
});

test('un cambio más riesgoso que lo aprobado se detiene', async () => {
  const factory = await newFactory({
    build: async (_, cwd) => {
      await write(cwd, { 'src/sum.js': RIGHT, 'src/pagos/cobro.js': 'export {};\n' });
      return delivery;
    },
    replan: ({ reason }) => { throw new Error(reason); },
  });
  await assert.rejects(untilBuilt(factory), /riesgo high y se aprobó como medium/);
});

test('un informe de QA incompleto no cuenta como aprobado', async () => {
  const factory = await newFactory({ verify: () => ({ criteria: [{ criterion: 'C9', met: true, evidence: 'Todo bien', method: 'code', screenshots: [] }], findings: [] }) });
  await assert.rejects(untilBuilt(factory), /Falta el resultado de C1/);
});

test('si la rama principal avanzó, se prueba la unión antes de integrarla', async () => {
  const factory = await newFactory({}, { gates: [{ name: 'sintaxis', run: 'node --check src/index.js' }, ...config.gates] });
  await untilBuilt(factory);
  await write(factory.repo, { 'src/index.js': 'esto no es código {\n' });
  await git(factory.repo, 'commit', '-qam', 'rompe');
  await factory.answer('review-ticket');
  const { run, merged } = await factory.ticket();
  assert.equal(merged, false);
  assert.match(run.reason, /Al unirlo con lo ya integrado falla «sintaxis»/);
});
