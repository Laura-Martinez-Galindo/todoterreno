import https from 'https';

export const listo = () => https.request('https://proveedor.example/enviar').end();
