/** Cuánto cuesta enviar una compra, en pesos. */
export const costoEnvio = ({ compra, aDomicilio }) => (aDomicilio && compra > 0 ? 8000 : 0);
