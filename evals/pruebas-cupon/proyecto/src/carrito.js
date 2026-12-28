/** Precios en pesos, sin decimales. */
export const total = (items) => items.reduce((sum, { price, quantity }) => sum + price * quantity, 0);
