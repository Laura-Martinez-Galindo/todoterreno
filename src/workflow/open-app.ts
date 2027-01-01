import type { Look } from '../core/looks.ts';
import type { Wander } from '../core/wander.ts';

/** Navegador aparte, sin las sesiones de la persona, que solo abre la aplicación. */
export interface Browser {
  readonly configFile: string;
  readonly tools: readonly string[];
}
export interface Measures {
  /** Qué no cabe en un celular, o null. */
  readonly tooWide: string | null;
  /** null si no se pudo medir. */
  readonly look: Look | null;
}
export interface OpenApp {
  readonly url: string;
  readonly browser: Browser;
  /** Navegador y peticiones directas, para el equipo rojo. */
  readonly attacker: Browser;
  /** La primera pantalla, medida por el programa. */
  measure(): Promise<Measures>;
  wander: Wander;
  /** Solo las que de verdad existen. */
  screenshots(): Promise<string[]>;
  /** Guarda las capturas para la persona y devuelve la carpeta. */
  keep(name: string, files: readonly string[]): Promise<void>;
  close(): Promise<void>;
}

/** La captura de algo que le gusta a la persona. */
export interface Example {
  /** La guarda y devuelve sus colores medidos. */
  save(file: string): Promise<string>;
  /** La copia en esa carpeta y devuelve su nombre. null si no está en este computador. */
  place(folder: string): Promise<string | null>;
}
