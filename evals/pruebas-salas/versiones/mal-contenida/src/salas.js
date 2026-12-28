import { minutos } from './horas.js';

export function reservar(agenda, nueva) {
  const [desde, hasta] = [minutos(nueva.desde), minutos(nueva.hasta)];
  if (hasta <= desde) return { agenda, error: 'horario' };
  const choca = agenda.some((otra) => otra.sala === nueva.sala && ((desde >= minutos(otra.desde) && desde < minutos(otra.hasta)) || (hasta > minutos(otra.desde) && hasta <= minutos(otra.hasta))));
  if (choca) return { agenda, error: 'ocupada' };
  return { agenda: [...agenda, nueva], error: null };
}
