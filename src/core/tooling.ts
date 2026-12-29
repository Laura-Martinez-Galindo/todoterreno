const SIGNS: readonly (readonly [RegExp, (name: string) => string])[] = [
  // Una ruta que falta puede ser justo lo que hay que construir; un paquete, no.
  [/Cannot find (?:package|module) '((?:@[\w.-]+\/)?[\w-][\w.-]*)(?:\/[^']*)?'/, (name) => `el proyecto no tiene instalado «${name}»`],
  [/(Executable doesn't exist)|browserType\.launch: (?:Chromium|Failed)/, () => 'falta el navegador de las pruebas'],
  [/'?([\w.-]+)'? (?:is not recognized as an internal or external command|no se reconoce como un comando)|(?:sh|bash): (?:\d+: |line \d+: )?([\w.-]+): (?:command )?not found/, (name) => `no existe el comando «${name}»`],
];

/** Qué le falta al proyecto para correr una prueba, o null si falló por otra cosa. */
export function missingTool(output: string): string | null {
  for (const [pattern, reason] of SIGNS) {
    const found = pattern.exec(output);
    if (found !== null) return reason(found[1] ?? found[2] ?? '');
  }
  return null;
}
