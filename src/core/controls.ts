/** Archivos que deciden qué exigen los controles o qué leen los agentes. Quien los cambia puede aprobarse a sí mismo. */
const TOOLS = ['vitest', 'jest', 'playwright', 'eslint', 'stylelint', 'prettier', 'knip'];
export const CONTROL_FILES: readonly string[] = [
  ...TOOLS.map((tool) => `**/${tool}.config.*`),
  '**/tsconfig*.json', '**/.eslintrc*', '**/biome.json*', '**/knip.json*', '**/.npmrc', '**/.pnpmfile.cjs', '**/CLAUDE*.md', '**/AGENTS.md', '**/.mcp.json', '.husky/**',
];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function scriptsOf(manifest: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(manifest);
    return isObject(parsed) && isObject(parsed['scripts']) ? parsed['scripts'] : {};
  } catch {
    return {};
  }
}

/** Agregar un comando se puede. Cambiar o quitar uno que ya existe puede apagar un control. */
export function scriptsProblem(before: string, after: string): string | null {
  const [old, now] = [scriptsOf(before), scriptsOf(after)];
  const touched = Object.keys(old).filter((name) => old[name] !== now[name]);
  return touched.length === 0 ? null : `Cambiaste comandos de package.json que ya existían: ${touched.join(', ')}. Los controles dependen de ellos: déjalos como estaban`;
}
