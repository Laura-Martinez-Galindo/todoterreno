import { z } from 'zod';
import { file, text } from './fields.ts';
import { laterSchema } from './inbox.ts';
import { type Attack, ATTACKS } from './security.ts';

const category = z.enum(ATTACKS);

/** Revisión de seguridad leyendo el código. Es una sospecha hasta que una prueba la confirme. */
export const auditSchema = z.strictObject({
  weaknesses: z.array(z.strictObject({
    category,
    file,
    /** Una línea del archivo, copiada tal cual, donde está o falta la protección. */
    line: text(300),
    problem: text(500),
    /** A quién afecta y qué pierde. */
    harm: text(300),
    /** Qué prueba normal lo confirmaría: con qué datos y qué debería pasar. */
    check: text(500),
  })).max(5),
  /** Qué se revisó en cada tema, también donde no hay nada. */
  reviewed: z.array(z.strictObject({ category, conclusion: text(400) })).min(ATTACKS.length).max(ATTACKS.length),
  later: laterSchema,
});
export type Audit = z.infer<typeof auditSchema>;

export const missingCategories = ({ reviewed }: Audit): string[] => ATTACKS.filter((name) => !reviewed.some((item) => item.category === name));

/** El equipo azul recibe una sospecha con la misma forma que un ataque: por dónde, qué se consigue y dónde se ve. */
export const suspicionOf = ({ category: kind, file: path, line, problem, harm, check }: Audit['weaknesses'][number]): Attack => ({
  category: kind, goal: harm, steps: check, result: 'broke', evidence: `${problem} En ${path}: ${line}`.slice(0, 600), screenshots: [],
});
