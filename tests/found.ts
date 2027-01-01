import type { Found } from '../src/core/prepare.ts';

const NOTHING: Found = { files: [], texts: {}, unignored: [], windows: false, githubBranch: null, docker: false, playwright: null, previous: null, unisolated: false };
/** Lo que `preparar` encuentra en un proyecto con estos archivos. */
export const foundIn = (texts: Readonly<Record<string, string>>, change: Partial<Found> = {}): Found => ({ ...NOTHING, ...change, texts, files: [...Object.keys(texts), ...(change.files ?? [])] });
/** El mismo, con un package.json en la raíz. */
export const nodeIn = (manifest: object, change: Partial<Found> = {}): Found => foundIn({ 'package.json': JSON.stringify(manifest) }, change);
