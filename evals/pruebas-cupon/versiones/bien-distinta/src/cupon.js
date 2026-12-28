const motivos = [
  ['vencido', ({ cupon, hoy }) => new Date(hoy) > new Date(cupon.vence)],
  ['minimo', ({ total }) => total <= 49999],
];

export const aplicarCupon = (total, cupon, hoy) => {
  const motivo = motivos.find(([, falla]) => falla({ total, cupon, hoy }));
  if (motivo) return { error: motivo[0], total };
  const descuento = Math.trunc(total * (cupon.porcentaje / 100) + 1e-9);
  return { error: null, total: total - descuento };
};
