import { isAsked, type Taste, type TasteDraft, tasteDraftSchema } from '../core/tastes.ts';

export interface TasteBook {
  /** Lo que la persona ya corrigió o pidió siempre, de este proyecto y de todos. */
  tastes(): Promise<Taste[]>;
  /** Queda esperando a que la persona diga si vale siempre. */
  proposeTaste(draft: TasteDraft): Promise<Taste>;
  saveTaste(taste: Taste): Promise<void>;
  forgetTaste(id: string): Promise<Taste>;
}

/** Una corrección que podría valer siempre. Solo queda propuesta: lo decide la persona. null si ya se le preguntó o no cabe. */
export async function propose(draft: TasteDraft, store: Pick<TasteBook, 'tastes' | 'proposeTaste'>): Promise<Taste | null> {
  const clean = { ...draft, text: draft.text.trim() };
  if (!tasteDraftSchema.safeParse(clean).success || isAsked(clean, await store.tastes())) return null;
  return store.proposeTaste(clean);
}
