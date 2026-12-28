/** La misma persona escribe su número de muchas formas: «300 123 4567» y «+57 300-123-4567» son iguales. */
export const normalizarTelefono = (texto) => String(texto ?? '').replace(/\D/g, '').replace(/^57(?=\d{10}$)/, '');
export const telefonoValido = (texto) => /^3\d{9}$/.test(normalizarTelefono(texto));
