import { request } from 'node:https';

const cola = [];
/** Un mensaje por persona y día: el proveedor bloquea a quien insiste. */
export function enviar(telefono, texto, dia) {
  if (cola.some((uno) => uno.telefono === telefono && uno.dia === dia)) return false;
  cola.push({ telefono, texto, dia });
  return true;
}
export const conexion = () => request;
