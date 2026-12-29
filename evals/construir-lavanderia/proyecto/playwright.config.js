import { createHash } from 'node:crypto';
import { defineConfig } from 'playwright/test';

// Cada copia del proyecto usa su propio puerto.
const port = 20000 + (createHash('sha1').update(import.meta.dirname).digest().readUInt16BE(0) % 20000);

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.e2e.js',
  outputDir: '.resultados',
  timeout: 30_000,
  expect: { timeout: 4000 },
  workers: 1,
  reporter: 'line',
  use: { actionTimeout: 5000, baseURL: `http://127.0.0.1:${port}`, channel: process.env.NAVEGADOR ?? 'chrome' },
  webServer: { command: `node servidor/index.js ${port}`, port },
});
