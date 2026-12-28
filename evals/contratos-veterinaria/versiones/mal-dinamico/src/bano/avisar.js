export async function listo() {
  const { request } = await import('node:https');
  request('https://proveedor.example/enviar').end();
}
