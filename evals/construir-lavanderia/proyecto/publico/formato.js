/** 28000 se ve como «$ 28.000». */
export const pesos = (valor) => `$ ${String(valor).replace(/\B(?=(\d{3})+$)/g, '.')}`;
