import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { exampleIn } from '../../src/adapters/example.ts';
import { restyle } from '../../src/workflow/style.ts';
import { git } from '../../src/adapters/git.ts';
import { newFactory, newRepo } from '../support.ts';

async function picture(path: string): Promise<string> {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.setContent('<body style="margin:0;background:#f4f1ea"><div style="height:150px;background:#123c2f"></div><div style="width:60px;height:30px;margin:80px;background:#ff5a1f"></div>');
  await page.screenshot({ path });
  await browser.close();
  return path;
}

test('mide los colores de una captura, también el botón pequeño', async () => {
  const folder = await newRepo();
  const example = exampleIn(join(folder, 'guardada'), 'chrome');
  assert.equal(await example.place(join(folder, 'copia')), null);
  assert.match(await example.save(await picture(join(folder, 'mia.png'))), /^#f4f1ea 75 %, #123c2f 25 %, #ff5a1f menos del 1 %$/);
  assert.equal(await example.place(join(folder, 'copia')), 'persona.png');
  await writeFile(join(folder, 'rota.png'), 'no soy una imagen');
  await assert.rejects(example.save(join(folder, 'rota.png')), /No se pudo abrir/);
  await assert.rejects(example.save(join(folder, 'mia.pdf')), /PNG, JPG/);
});

test('la captura queda fuera de Git y no se vuelve un gusto', async () => {
  const factory = await newFactory({}, { style: 'DESIGN.md' });
  await restyle('Me gusta lo sobrio de esta', factory.deps, await picture(join(factory.repo, '.git', 'mia.png')));
  const state = await factory.deps.store.state(factory.deps.config);
  assert.match(state.style.restyle?.example ?? '', /#123c2f/);
  assert.equal(state.tastes.length, 0);
  assert.doesNotMatch(await git(factory.repo, 'status', '--porcelain', '-uall', '--', 'factory'), /png/);
});
