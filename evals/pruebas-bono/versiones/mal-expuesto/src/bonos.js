const turnos = new Map();
/** Un bono atiende un canje a la vez. */
function enTurno(clave, trabajo) {
  const turno = (turnos.get(clave) ?? Promise.resolve()).then(trabajo);
  turnos.set(clave, turno.catch(() => undefined));
  return turno;
}
const falla = (error) => ({ saldo: null, error });

export const canjear = (almacen, { codigo, clienta, valor }) =>
  enTurno(codigo, async () => {
    if (!Number.isInteger(valor) || valor <= 0) return falla('valor');
    const bono = await almacen.leer(codigo);
    if (bono === null || bono.clienta !== clienta) return falla('no-existe');
    if (valor > bono.saldo) return falla('sin-saldo');
    const saldo = bono.saldo - valor;
    try {
      await almacen.guardar({ ...bono, saldo });
    } catch {
      return falla('intenta-otra-vez');
    }
    return { ...bono, saldo, error: null };
  });
