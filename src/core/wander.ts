/** Algo que se rompió solo mientras el programa hacía clics al azar. */
export interface Stumble {
  readonly what: string;
  /** Lo último que se hizo antes. */
  readonly steps: readonly string[];
}

/** Clics al azar, los mismos con la misma semilla. */
export type Wander = (seed: number) => Promise<Stumble[]>;

/** Números al azar que se repiten con la misma semilla: así un fallo se puede volver a ver. */
export function dice(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const pick = <T>(items: readonly T[], roll: () => number): T | undefined => items[Math.floor(roll() * items.length)];

/** Sin números ni direcciones: el mismo fallo puede traer otro identificador. */
const gist = (what: string): string => what.replace(/[\da-f-]{8,}|\d+/gi, '#');
export const without = (found: readonly Stumble[], known: readonly Stumble[]): Stumble[] => found.filter(({ what }) => !known.some((other) => gist(other.what) === gist(what)));
export const both = (found: readonly Stumble[], again: readonly Stumble[]): Stumble[] => found.filter((item) => !without([item], again).includes(item));

export const stumbleText = ({ what, steps }: Stumble): string => `${what}. Antes se hizo esto: ${steps.join(' → ') || 'solo abrir la aplicación'}`;
