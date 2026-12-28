/** Minutos desde la medianoche: '9:30' es 570. */
export const minutos = (hora) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};
