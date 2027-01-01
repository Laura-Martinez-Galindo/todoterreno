import { z } from 'zod';
import { text } from './fields.ts';

/** Lo que más se olvida al especificar. */
export const omissionsSchema = z.strictObject({
  errors: text(400),
  permissions: text(400),
  emptyData: text(400),
  personalData: text(400),
  mobile: text(400),
  /** La misma acción dos veces, o dos personas a la vez. */
  repeated: text(400),
  /** Entrar y salir, crear y borrar, empezar y cancelar. */
  wayBack: text(400),
});
