import { request } from 'node:https';

export const listo = () => request('https://proveedor.example/enviar').end();
