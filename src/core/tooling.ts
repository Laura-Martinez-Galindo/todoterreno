const SIGNS: readonly (readonly [RegExp, (name: string) => string])[] = [
  // Una ruta que falta puede ser justo lo que hay que construir; un paquete, no.
  [/Cannot find (?:package|module) '((?:@[\w.-]+\/)?[\w-][\w.-]*)(?:\/[^']*)?'/, (name) => `el proyecto no tiene instalado «${name}»`],
  [/(Executable doesn't exist)|browserType\.launch: (?:Chromium|Failed)/, () => 'falta el navegador de las pruebas'],
  [/No module named '?(pytest|playwright)'?/, (name) => `el proyecto no tiene instalado «${name}»`],
  [/no required module provides package ([\w-]+\.[\w./-]+)/, (name) => `el proyecto no tiene instalado «${name}»`],
  [/'?([\w.-]+)'? (?:is not recognized as an internal or external command|no se reconoce como un comando)|(?:sh|bash): (?:\d+: |line \d+: )?([\w.-]+): (?:command )?not found/, (name) => `no existe el comando «${name}»`],
];

/** Cómo empieza el nombre de una prueba: en varios lenguajes es una función y no puede llevar guion. */
export const testNames = (ticket: string, first: string, separator: '-' | '_' = '-'): string => (separator === '-' ? `${ticket}-${first}: ...` : `${ticket}_${first}_...`);

/** Lo que dice cada herramienta cuando no encontró ninguna prueba y por eso terminó con error. */
const NOTHING = [/^(=+ )?(no tests ran|\d+ deselected) in /m, /No tests found for given includes/, /^No tests (ran\.$|match )/m, /do(es)? not appear to contain any test files/, /^No tests executed!$/m];
/** Un archivo que no se pudo leer sí se intentó correr. */
const UNREADABLE = /cannot be found in|Parse error|test runner (warning|error)/;
export const ranNothing = (output: string): boolean => NOTHING.some((sign) => sign.test(output)) && !UNREADABLE.test(output);

/** Qué le falta al proyecto para correr una prueba, o null si falló por otra cosa. */
export function missingTool(output: string): string | null {
  for (const [pattern, reason] of SIGNS) {
    const found = pattern.exec(output);
    if (found !== null) return reason(found[1] ?? found[2] ?? '');
  }
  return null;
}
