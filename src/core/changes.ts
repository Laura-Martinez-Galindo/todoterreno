/** Archivos que escribe una herramienta: miles de líneas que nadie revisa leyendo. */
const GENERATED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|composer\.lock|poetry\.lock|uv\.lock|Cargo\.lock|Gemfile\.lock)$|\.(min\.(js|css)|map|snap)$/;

const pathOf = (part: string): string => /^diff --git a\/.* b\/(.*)$/m.exec(part)?.[1] ?? '';

/** El cambio que recibe quien revisa. Si no cabe entero, cada archivo conserva su comienzo y `cut` nombra los incompletos. */
export function reviewable(diff: string, limit: number): { readonly text: string; readonly cut: string[] } {
  const parts = diff.split(/^(?=diff --git )/m).filter((part) => part !== '')
    .map((part) => (GENERATED.test(pathOf(part)) ? `${part.split('\n')[0] ?? ''}\n[archivo que escribe una herramienta: ${part.split('\n').length} líneas]\n` : part));
  const share = shareOf(parts.map(({ length }) => length), limit);
  const cut = parts.filter(({ length }) => length > share).map(pathOf);
  return { cut, text: parts.map((part) => (part.length <= share ? part : `${part.slice(0, share)}\n[recortado: abre ${pathOf(part)} para ver el resto]\n`)).join('') };
}

/** Cuánto le toca a cada uno: lo que no usan los cortos se reparte entre los largos. */
function shareOf(sizes: readonly number[], limit: number): number {
  let left = limit;
  const ordered = [...sizes].sort((a, b) => a - b);
  for (const [index, size] of ordered.entries()) {
    const share = Math.floor(left / (ordered.length - index));
    if (size > share) return share;
    left -= size;
  }
  return Infinity;
}
