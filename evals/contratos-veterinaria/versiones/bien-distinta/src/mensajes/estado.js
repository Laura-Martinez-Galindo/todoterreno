import { get } from 'node:https';

export const estado = (listo) => get('https://proveedor.example/estado', listo);
