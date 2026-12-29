import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { fileLab } from '../../src/adapters/lab.ts';
import { passesProgram } from '../../src/core/evals.ts';
import { doubtful, misuseProblem } from '../../src/core/misuse.ts';
import { builderPaths, editRules } from '../../src/core/policy.ts';
import { decisionText } from '../../src/core/present.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { config, newFactory, ticketDraft, untilBuilt, write, delivery, RIGHT } from '../support.ts';

const { misuse } = ticketDraft;
const criteria = Array.from({ length: 7 }, (_, index) => ({ id: `C${index + 1}` }));
const covering = (...ids: readonly string[]) => misuse.map((item, index) => ({ ...item, criterion: ids[index] ?? null }));

test('cada mal uso se responde una vez, y el que aplica tiene un criterio', () => {
  assert.equal(misuseProblem(ticketDraft), null);
  assert.match(misuseProblem({ criteria, misuse: misuse.slice(1) }) ?? '', /Revisa: ajeno \(alguien sin sesión/);
  assert.match(misuseProblem({ criteria, misuse: covering('C9') }) ?? '', /nombra C9/);
  assert.match(misuseProblem({ criteria: criteria.slice(0, 1), misuse: covering('C1') }) ?? '', /todos los criterios son de mal uso/);
  assert.equal(misuseProblem({ criteria, misuse: covering('C6', 'C7') }), null);
  assert.match(misuseProblem({ criteria, misuse: covering('C7') }) ?? '', /6 criterios[^]*Divídelo/);
});

test('el autor de pruebas recibe la skill solo si hay un mal uso que probar', () => {
  assert.ok(!skillsOf('tests', { ticket: ticketDraft }).includes('casos-de-abuso'));
  assert.ok(skillsOf('tests', { ticket: { ...ticketDraft, misuse: covering('C1') } }).includes('casos-de-abuso'));
});

test('si el código abre una entrada y el plan dijo que no aplicaba, la persona lo ve', async () => {
  const lines = ['src/a.js:3 abre una entrada al servidor'];
  assert.equal(doubtful(ticketDraft, lines).length, 2);
  assert.deepEqual(doubtful({ misuse: covering('C1', '', 'C2') }, lines), []);
  assert.deepEqual(doubtful(ticketDraft, []), []);
  const factory = await newFactory({
    build: async (_, cwd) => {
      await write(cwd, { 'src/sum.js': `${RIGHT}export const open = (app) => app.get('/sum', () => 1);\n` });
      return delivery;
    },
  });
  await untilBuilt(factory);
  const text = decisionText(await factory.deps.store.state(factory.deps.config), { kind: 'review-ticket', id: 'T001' }, []);
  assert.match(text, /nadie probó este mal uso: alguien sin sesión[^]*Solo es un cálculo/);
});

test('Claude Code recibe permiso de escribir solo en las carpetas del paso', () => {
  const one = editRules([...builderPaths(config, 'backend')]);
  assert.ok(one.allow.includes('Edit(src/**)') && one.deny.includes('Edit(src/ui/**)') && one.deny.includes('Edit(.git/**)'));
  const both = editRules(['backend', 'frontend'].map((profile) => builderPaths(config, profile).join(', ')));
  assert.ok(both.allow.includes('Edit(src/ui/**)') && !both.deny.includes('Edit(src/ui/**)'), 'una parte no le quita a la otra');
  assert.ok(both.deny.includes('Edit(tests/acceptance/**)'));
  const args = claudeArguments('build', '', config, undefined, ['src/**']);
  assert.equal(args[args.indexOf('--allowedTools') + 1], 'Read,Glob,Grep,Edit(src/**)');
  assert.ok(!args.includes('acceptEdits'));
});

test('los casos de dividir en tickets rechazan un plan que olvida el mal uso', async () => {
  const items = await fileLab(join(import.meta.dirname, '..', '..'), config, () => undefined).cases('tickets');
  assert.deepEqual(items.map(({ reserved }) => reserved).sort(), [false, true]);
  for (const { checks } of items) assert.ok(checks.every((check) => check.kind === 'program' && !passesProgram(check, { tickets: [ticketDraft] })));
});
