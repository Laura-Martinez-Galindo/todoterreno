export async function resumen() {
  const datos = await import('../datos/pedidos.js');
  return `<p>${datos.todos().length} pedidos</p>`;
}
