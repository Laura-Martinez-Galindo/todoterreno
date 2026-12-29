import type { Dependencies } from './ports.ts';
import { runGates, withWorkspace } from './gates.ts';

/** Si la rama principal avanzó desde que se probó el cambio, se prueba la unión antes de aceptarla. Devuelve qué lo impide, o null. */
export async function integrate(commit: string, deps: Dependencies): Promise<string | null> {
  const { repository, remote } = deps;
  const head = await repository.head();
  await remote?.requireCurrent(head);
  return withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(head);
    const merged = await workspace.combine(cwd, head, commit).catch(() => null);
    if (merged === null) return 'Choca con otro cambio que ya se integró';
    if (merged !== commit) {
      const failure = await runGates(cwd, deps);
      if (failure !== null) return `Al unirlo con lo ya integrado falla «${failure.source}»:\n${failure.detail}`;
    }
    // Primero GitHub: si rechaza la subida, aquí no puede quedar como unido.
    // GitHub da por unido el pull request cuando su rama principal contiene ese commit: queda justo lo que se probó.
    await remote?.push(merged);
    await repository.advance(merged);
    return null;
  });
}
