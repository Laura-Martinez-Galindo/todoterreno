import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type DesignSystemState, lint } from '@google/design.md/linter';
import { MAX_STYLE, scaleProblem } from '../core/style.ts';
import type { CheckStyle } from '../workflow/ports.ts';

const clean = (value: string): string => value.replace(/[&<>"';{}]/g, '');

type Size = NonNullable<ReturnType<DesignSystemState['spacing']['get']>>;
const pixels = (size: Size | undefined): number | null => (size?.unit === 'px' ? size.value : size?.unit === 'rem' ? size.value * 16 : null);

/** Una muestra que la persona entiende sin leer el archivo: colores, letras y los componentes con sus colores reales. */
function sample({ colors, typography, rounded }: DesignSystemState): string {
  const swatches = [...colors].map(([name, { hex }]) => `<li><b style="background:${clean(hex)}"></b>${clean(name)}<br><small>${clean(hex)}</small></li>`);
  const letters = [...typography].map(([name, { fontFamily = 'inherit', fontSize, fontWeight = 400 }]) =>
    `<p style="font-family:${clean(fontFamily)},system-ui;font-weight:${fontWeight};font-size:${fontSize === undefined ? '1rem' : `${fontSize.value}${clean(fontSize.unit)}`}">${clean(name)}: así se lee un texto</p>`);
  const corners = [...rounded].map(([name, { value, unit }]) => `<li><b class="esquina" style="border-radius:${value}${clean(unit)}"></b>${clean(name)}</li>`);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Estilo del proyecto</title>
<style>body{margin:0 auto;padding:24px;max-width:900px;font:16px/1.5 system-ui}ul{display:flex;flex-wrap:wrap;gap:16px;padding:0;list-style:none}b{display:block;width:120px;height:72px;border:1px solid #0003}.esquina{background:#ddd}</style></head>
<body><h1>Estilo del proyecto</h1><h2>Colores</h2><ul>${swatches.join('')}</ul><h2>Letras</h2>${letters.join('')}<h2>Esquinas</h2><ul>${corners.join('')}</ul></body></html>`;
}

/** Comprueba DESIGN.md con la herramienta de su formato: referencias rotas y colores que no se leen. Si sirve, deja la muestra en `folder`. */
export const styleChecker = (folder: string): CheckStyle => async (markdown) => {
  if (markdown.length > MAX_STYLE) return `ocupa ${markdown.length} caracteres y el tope es ${MAX_STYLE}`;
  const { findings, designSystem } = lint(markdown);
  const wrong = findings.filter(({ severity, rule }) => severity === 'error' || rule === 'contrast-ratio');
  if (wrong.length > 0) return wrong.map(({ path = '', message }) => `${path} ${message}`.trim()).join('\n');
  if (designSystem.colors.size === 0 || designSystem.typography.size === 0) return 'le faltan los colores o las letras al comienzo, entre las líneas ---';
  const { spacing, typography } = designSystem;
  const scale = scaleProblem([...spacing.values()].map(pixels).filter((value) => value !== null), [...typography.values()].map(({ fontSize }) => pixels(fontSize)).filter((value) => value !== null));
  if (scale !== null) return scale;
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'index.html'), sample(designSystem));
  return null;
};
