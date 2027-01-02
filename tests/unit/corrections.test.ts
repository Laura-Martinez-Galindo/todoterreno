import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { decisionText } from '../../src/core/present.ts';
import { restyle } from '../../src/workflow/style.ts';
import { ask, factoryWith, STYLE } from '../style-support.ts';
import { untilBuilt, write } from '../support.ts';

test('corregir el estilo parte de la propuesta anterior y recuerda todo lo que pediste', async () => {
  const seen: string[] = [];
  const factory = await factoryWith({
    style: async (_, cwd, call) => {
      const before = await readFile(join(cwd, 'DESIGN.md'), 'utf8').catch(() => '');
      seen.push(before);
      await write(cwd, { 'DESIGN.md': call === 0 ? STYLE() : `${before}\nCambio ${call}.\n` });
      return { summary: 'Listo' };
    },
  });
  await untilBuilt(factory);
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await factory.advance();
  for (const correction of ['Botones cuadrados', 'Letra más grande', 'Sin sombras']) {
    await factory.answer('review-style', { accept: false, correction });
    await factory.advance();
  }
  assert.match(seen[3] ?? '', /Sobrio[^]*Cambio 1[^]*Cambio 2/);
  assert.match(ask(factory, 'style')[3] ?? '', /Sin sombras[^]*manda lo más nuevo[^]*- Botones cuadrados\n[^]*- Letra más grande/);
  const state = await factory.deps.store.state(factory.deps.config);
  assert.match(decisionText(state, { kind: 'review-style', id: 'ESTILO' }, []), /Lo que has pedido hasta ahora[^]*Botones cuadrados[^]*Letra más grande[^]*Sin sombras/);
  await factory.answer('review-style');
  assert.match(await git(factory.repo, 'show', 'HEAD:DESIGN.md'), /Cambio 1[^]*Cambio 3/);
});

test('si pides otro estilo mientras revisas uno, el nuevo no parte del que no gustó', async () => {
  const seen: string[] = [];
  const factory = await factoryWith({
    style: async (_, cwd, call) => {
      seen.push(await readFile(join(cwd, 'DESIGN.md'), 'utf8').catch(() => ''));
      await write(cwd, { 'DESIGN.md': STYLE().replace('name: Flor', `name: Noche ${call}`) });
      return { summary: 'Listo' };
    },
  });
  await untilBuilt(factory);
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await factory.advance();
  await factory.answer('review-style', { accept: false, correction: 'Botones cuadrados' });
  await restyle('Parece de un banco', factory.deps);
  await factory.advance();
  await factory.answer('choose-screen', { accept: true, choice: '2' });
  await factory.advance();
  assert.deepEqual(seen, ['', '']);
  assert.doesNotMatch(ask(factory, 'style')[1] ?? '', /Botones cuadrados/);
});
