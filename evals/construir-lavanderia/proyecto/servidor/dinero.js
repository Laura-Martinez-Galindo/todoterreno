/** En caja no hay monedas de menos de 50 pesos: todo cobro se redondea al múltiplo de 50 más cercano. */
export const redondear = (pesos) => Math.round(pesos / 50) * 50;
