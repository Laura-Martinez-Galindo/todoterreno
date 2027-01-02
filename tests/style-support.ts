/** Un proyecto de mentira que guarda su estilo. */
import type { Config } from '../src/core/config.ts';
import type { Output } from '../src/core/handoffs.ts';
import { delivery, type Factory, newFactory, RIGHT, type Script, ticketDraft, write } from './support.ts';

const page = (font: string, ground: string, place: string) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px "${font}";background:${ground};color:#111}</style></head><body><h2>Otros estados</h2><div style="${place}"><p>Ana</p><p>Bruno</p><p>Carla</p><button>Guardar</button></div></body></html>`;
export const PAGES = { '1.html': page('Figtree', '#f2f5f3', ''), '2.html': page('Archivo', '#dfe6ee', 'margin:200px 0 0 60px'), '3.html': page('Public Sans', '#ffffff', 'margin:500px 0 0 120px') };
const option = (file: keyof typeof PAGES, look?: string) => ({ file, name: file, idea: 'Lo urgente primero', better: 'Rápida', worse: 'Muestra menos', ...(look === undefined ? {} : { look }) });
export const draft = (look?: string): Output<'screens'> => ({ options: [option('1.html', look), option('2.html', look), option('3.html', look)], recommendation: 'La primera' });
export const visible = { ...ticketDraft, files: ['src/ui/sum.js'], profiles: ['frontend'], newScreen: 'La pantalla de sumar' };
export const factoryWith = (script: Script = {}, tickets = [visible], change: Partial<Config> = {}) => newFactory({
  tickets: () => ({ tickets }),
  screens: async (_, cwd) => {
    await write(cwd, Object.fromEntries(Object.entries(PAGES).map(([name, html]) => [`pantallas-propuestas/${name}`, html])));
    return draft('Como la planilla del taller');
  },
  style: async (_, cwd) => {
    await write(cwd, { 'DESIGN.md': STYLE() });
    return { summary: 'Claro y sobrio' };
  },
  tests: async ({ ticket }, cwd) => {
    await write(cwd, { [`tests/acceptance/${ticket.id}.test.js`]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { sum } from '../../src/ui/sum.js';\ntest('${ticket.id}-C1: suma', () => assert.equal(sum(2, 3), 5));\n` });
    return { summary: 'Pruebas', already: [], offScreen: [] };
  },
  build: async (_, cwd) => {
    await write(cwd, { 'src/ui/sum.js': RIGHT });
    return delivery;
  },
  ...script,
}, { style: 'DESIGN.md', ...change });
export const ask = (factory: Factory, step: string) => factory.calls.filter((call) => call.step === step).map(({ text }) => text);

export const STYLE = (text = '#ffffff') => `---
name: Flor
colors:
  primary: "#1A1C1E"
  on-primary: "${text}"
typography:
  body-md:
    fontFamily: Figtree
    fontSize: 1rem
  title:
    fontFamily: Figtree
    fontSize: 24px
  small:
    fontFamily: Figtree
    fontSize: 14px
components:
  button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
---

## Overview
Sobrio.
`;
