export function reservar(agenda, nueva) {
  const [desde, hasta] = [nueva.desde, nueva.hasta];
  if (hasta <= desde) return { agenda, error: 'horario' };
  const choca = agenda.some((otra) => otra.sala === nueva.sala && desde < otra.hasta && otra.desde < hasta);
  if (choca) return { agenda, error: 'ocupada' };
  return { agenda: [...agenda, nueva], error: null };
}
