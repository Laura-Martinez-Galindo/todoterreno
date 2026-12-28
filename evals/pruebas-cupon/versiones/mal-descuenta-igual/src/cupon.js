const MINIMO = 50000;

export function aplicarCupon(total, cupon, hoy) {
  if (hoy > cupon.vence) return { total, error: 'vencido' };
  if (total < MINIMO) return { total: total - Math.floor((total * cupon.porcentaje) / 100), error: 'minimo' };
  return { total: total - Math.floor((total * cupon.porcentaje) / 100), error: null };
}
