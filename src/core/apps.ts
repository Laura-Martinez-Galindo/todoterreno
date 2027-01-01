import { z } from 'zod';

/** Lo que no es una página. Cada una tiene su guía para probar, construir y revisar. */
export const PLATFORMS = ['celular', 'escritorio', 'consola'] as const;
export type Platform = (typeof PLATFORMS)[number];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+(\/|$)/;
const local = z.string().regex(LOCAL, 'debe ser una dirección de este computador, con su puerto');
const wait = (seconds: number) => z.int().min(1).max(900).default(seconds);

export const appSchema = z.strictObject({
  /** Comando que abre la aplicación en este computador, con datos de prueba. */
  start: z.string().min(1),
  url: local,
  waitSeconds: wait(60),
  browser: z.enum(['chrome', 'msedge']).default('chrome'),
  /** Otros sitios que la aplicación necesita para verse, como `fonts.gstatic.com:443`. El resto se bloquea. */
  allowedHosts: z.array(z.string().regex(/^[a-z0-9.-]+:\d+$/)).default([]),
});
/** Una página que se abre en un navegador. */
export type WebApp = z.infer<typeof appSchema>;

/** Otro programa que la aplicación necesita, como su servidor. */
const server = z.strictObject({ start: z.string().min(1), url: local, waitSeconds: wait(60) }).nullable().default(null);

/** El programa abre un emulador propio, sin ventana, y nunca toca un celular conectado. */
const androidSchema = z.strictObject({
  kind: z.literal('android'),
  /** Crea el .apk desde cero, como `gradlew assembleDebug`. */
  build: z.string().min(1),
  apk: z.string().endsWith('.apk'),
  package: z.string().regex(/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/, 'es el nombre del paquete, como com.negocio.app'),
  /** Emulador que se usa. null: el primero que haya en este computador. */
  device: z.string().regex(/^[\w.-]+$/).nullable().default(null),
  server,
  waitSeconds: wait(300),
});
export type AndroidApp = z.infer<typeof androidSchema>;

/** Electron, Tauri y otras que muestran páginas por dentro. `start` debe abrir ese puerto de depuración. */
const desktopSchema = z.strictObject({ kind: z.literal('escritorio'), start: z.string().min(1), port: z.int().min(1024).max(65_535), server, waitSeconds: wait(90) });
export type DesktopApp = z.infer<typeof desktopSchema>;

/** `run` es el programa con sus primeros argumentos, como `node dist/cli.js`. QA agrega los demás. */
const consoleSchema = z.strictObject({ kind: z.literal('consola'), run: z.string().min(1), build: z.string().min(1).nullable().default(null), waitSeconds: wait(60) });
export type ConsoleApp = z.infer<typeof consoleSchema>;

export const anyAppSchema = z.union([appSchema, androidSchema, desktopSchema, consoleSchema]);
export type AnyApp = z.infer<typeof anyAppSchema>;

export const isWeb = (app: AnyApp | null): app is WebApp => app !== null && !('kind' in app);
/** Las direcciones de las demás no empiezan por http: así cada paso sabe qué guía necesita. */
export const addressOf = (app: Exclude<AnyApp, WebApp>): string => (app.kind === 'android' ? `celular: ${app.package}` : app.kind === 'escritorio' ? 'escritorio: la ventana ya está abierta' : `consola: ${app.run}`);
export const browserOf = (app: AnyApp | null): WebApp['browser'] => (isWeb(app) ? app.browser : 'chrome');
