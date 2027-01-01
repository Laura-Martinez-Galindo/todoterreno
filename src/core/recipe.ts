import type { z } from 'zod';
import type { anyAppSchema, Platform } from './apps.ts';
import type { Config } from './config.ts';

/** Una carpeta del proyecto con su propio lenguaje, vista desde adentro. */
export interface Place {
  /** '' es la raíz; las demás terminan en `/`. */
  readonly folder: string;
  readonly files: readonly string[];
  /** Lo que dice un archivo donde se declaran dependencias, o ''. */
  readonly text: (file: string) => string;
  /** Los comandos correrán en Windows, no dentro de un contenedor. */
  readonly windows: boolean;
}

/** Lo que una tecnología necesita para pasar por los controles. Las rutas y los comandos son desde su carpeta. */
export interface Part {
  readonly name: string;
  readonly setup: string | null;
  /** Aislado, los controles no tienen internet: este comando deja descargado todo lo que usarán. Falta si `setup` ya lo hace. */
  readonly download?: string | null;
  readonly gates: readonly { readonly name: string; readonly run: string }[];
  readonly acceptance: Pick<Config['acceptance'], 'run' | 'one' | 'paths' | 'separator'> & { readonly e2e?: string[] | null };
  readonly lessons: Config['lessons'];
  /** Archivos de reglas que el constructor no puede aflojar. */
  readonly rules: readonly string[];
  /** Carpetas que crean sus herramientas y que Git debe ignorar. */
  readonly makes: readonly string[];
  /** null: no hay una imagen oficial con todo lo que pide. */
  readonly image: string | null;
  /** Dónde guarda lo que descarga. Aislado, debe quedar en la copia: el contenedor se borra al terminar. */
  readonly cache: Readonly<Record<string, string>>;
  /** Carpetas con pantallas, si siempre las tiene. */
  readonly screens: readonly string[];
  /** Controles que esta tecnología debería tener. */
  readonly expected: readonly string[];
  readonly app?: z.input<typeof anyAppSchema> | null | undefined;
  readonly platform?: Platform | null | undefined;
}

export type Recipe = (place: Place) => Part;
export const CACHE = '/proyecto/.factory/cache';
export const gate = (name: string, run: string) => ({ name, run });
export const has = (place: Place, pattern: RegExp): boolean => place.files.some((file) => pattern.test(file));
export const only = <T>(condition: boolean, ...items: T[]): T[] => (condition ? items : []);
/** Pruebas de aceptación y reglas aprendidas: el mismo comando en otra carpeta. */
export const suites = (separator: '-' | '_', paths: (folder: string) => string, run: (folder: string) => string, one: (folder: string) => string, names: readonly [acceptance: string, lessons: string] = ['tests/acceptance', 'tests/lessons']) => ({
  acceptance: { run: run(names[0]), one: one(names[0]), paths: [paths(names[0])], separator },
  lessons: { run: run(names[1]), paths: [paths(names[1])] },
});
export const inside = (folder: string): string => `${folder}/**`;
export const need = (found: boolean, what: string): void => {
  if (!found) throw new Error(`El proyecto no tiene ${what}, y sin eso nadie puede saber si un cambio sirve. Instálalo, guárdalo en Git y corre otra vez: factory preparar`);
};

/** null si el archivo no dice cómo se llama el paquete. */
export function androidApp(build: string, command: string, apk: string): Part['app'] {
  const name = /applicationId\s*=?\s*["']([\w.]+)["']/.exec(build)?.[1] ?? /namespace\s*=?\s*["']([\w.]+)["']/.exec(build)?.[1];
  return name === undefined ? null : { kind: 'android', build: command, apk, package: name };
}
