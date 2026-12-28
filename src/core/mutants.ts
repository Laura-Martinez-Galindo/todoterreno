/** Un cambio a propósito en una línea nueva. Si las pruebas siguen pasando, nadie vigila esa línea. */
export interface Mutant {
  readonly file: string;
  /** Desde 1. */
  readonly line: number;
  readonly before: string;
  readonly after: string;
}

const CODE = /\.(m?[jt]sx?|cjs|py|rb|go|java|kt|php|cs|swift|rs|dart)$/;
const IGNORED = /^\s*(\/\/|#|\*|\/\*|import\b|from\b|export \* )/;
/** Los fallos que más dejan pasar las pruebas son de condiciones y bordes (STING, arXiv 2604.01518). */
const CHANGES: readonly (readonly [RegExp, string])[] = [
  [/ >= /, ' > '], [/ <= /, ' < '], [/ > /, ' >= '], [/ < /, ' <= '],
  [/ === /, ' !== '], [/ !== /, ' === '], [/ == /, ' != '], [/ != /, ' == '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/ and /, ' or '], [/ or /, ' and '],
  [/ \+ /, ' - '], [/ - /, ' + '], [/ \* /, ' / '],
  [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'],
];

/** Elige hasta `limit` cambios, uno por línea y repartidos por todo lo nuevo. Recibe la salida de `git diff`. */
export function mutants(diff: string, limit: number): Mutant[] {
  const found = addedLines(diff).flatMap(({ file, line, text }): Mutant[] => {
    if (!CODE.test(file) || IGNORED.test(text)) return [];
    const code = hideStrings(text);
    for (const [pattern, replacement] of CHANGES) {
      const match = pattern.exec(code);
      if (match !== null) return [{ file, line, before: text, after: text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length) }];
    }
    return [];
  });
  const step = Math.max(1, found.length / limit);
  return Array.from({ length: Math.min(limit, found.length) }, (_, index) => found[Math.floor(index * step)]).filter((item) => item !== undefined);
}

export const mutantText = ({ file, line, before, after }: Mutant): string => `${file}:${line} \`${before.trim()}\` → \`${after.trim()}\``;

/** Un signo dentro de un texto no es una condición. Conserva las posiciones. */
const hideStrings = (text: string): string => text.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, (found) => '_'.repeat(found.length));

function addedLines(diff: string): { file: string; line: number; text: string }[] {
  const added: { file: string; line: number; text: string }[] = [];
  let file = '';
  let line = 0;
  for (const row of diff.split('\n')) {
    const start = /^@@ -\S+ \+(\d+)/.exec(row)?.[1];
    if (row.startsWith('+++ ')) file = row.replace(/^\+\+\+ (b\/)?/, '').trim();
    else if (start !== undefined) line = Number(start);
    else if (row.startsWith('+')) added.push({ file, line: line++, text: row.slice(1) });
    else if (row.startsWith(' ')) line++;
  }
  return added;
}
