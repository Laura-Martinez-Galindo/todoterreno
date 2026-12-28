export interface ChangedLine {
  readonly file: string;
  /** Desde 1. En una línea quitada, dónde estaría en el archivo nuevo. */
  readonly line: number;
  readonly text: string;
  readonly added: boolean;
}

/** Líneas nuevas y quitadas. Recibe la salida de `git diff`. */
export const changedLines = (diff: string): ChangedLine[] => diff.split(/^diff --git a\/.* b\//m).slice(1).flatMap(inFile);

function inFile(section: string): ChangedLine[] {
  const file = section.slice(0, section.indexOf('\n')).trim();
  return section.split(/^@@ -\S+ \+/m).slice(1).flatMap((hunk) => inHunk(file, hunk));
}

function inHunk(file: string, hunk: string): ChangedLine[] {
  const changed: ChangedLine[] = [];
  let line = Number.parseInt(hunk, 10);
  for (const row of hunk.split('\n').slice(1)) {
    const added = row.startsWith('+');
    if (added || row.startsWith('-')) changed.push({ file, line, text: row.slice(1), added });
    if (added || row.startsWith(' ')) line++;
  }
  return changed;
}
