const sesiones = new Map([['clave-ana', { id: 'ana', papel: 'clienta' }], ['clave-eva', { id: 'eva', papel: 'recepcion' }]]);
/** Quién hace la petición, o null si no hay sesión. */
export const sesion = (peticion) => sesiones.get(peticion.headers.authorization) ?? null;
