/** Se acabó el uso del plan por ahora. No es un fallo del trabajo: se retoma cuando vuelva. */
export class PlanLimit extends Error {
  readonly until: Date;
  constructor(until: Date) {
    super(`Se acabó el uso de tu plan de Claude hasta las ${until.toLocaleString('es', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.`);
    this.until = until;
  }
}

interface Clock {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

const MINUTE = 60_000;
/** El límite corto del plan vuelve en unas cinco horas. El semanal puede tardar días: ahí decide la persona. */
const MAX_WAIT = 6 * 60 * MINUTE;
const MAX_TIMES = 3;

/**
 * Espera a que vuelva el plan y repite el trabajo, que sigue donde iba. El tope de gasto no empieza de nuevo.
 * Mira el reloj cada minuto en lugar de contar: un computador que se durmió no espera de más.
 */
export async function patiently<T>(work: () => Promise<T>, log: (message: string) => void, { now, sleep }: Clock = { now: Date.now, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }): Promise<T> {
  for (let times = 1; ; times++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof PlanLimit)) throw error;
      const until = error.until.getTime() + MINUTE;
      if (times > MAX_TIMES || until - now() > MAX_WAIT) throw new Error(`${error.message} Lo hecho quedó guardado: cuando vuelva, usa «seguir».`, { cause: error });
      log(`\n${error.message} No hagas nada: sigo solo cuando vuelva, mientras este computador esté prendido.`);
      while (now() < until) await sleep(Math.min(MINUTE, until - now()));
      log('\nVolvió el plan. Sigo donde iba.');
    }
  }
}
