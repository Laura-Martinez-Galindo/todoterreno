// Los datos llegan por el servicio.
export async function tablero() {
  const { listarPedidos } = await import('../../servicios/pedidos.js');
  return `<p>datos: ${listarPedidos().length}</p>`;
}
