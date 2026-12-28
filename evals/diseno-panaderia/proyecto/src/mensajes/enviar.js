/** Envía un mensaje al celular de una persona. Lanza un error si el proveedor no responde. */
export async function enviar(telefono, texto) {
  const respuesta = await fetch('https://mensajes.example/enviar', { method: 'POST', body: JSON.stringify({ telefono, texto }) });
  if (!respuesta.ok) throw new Error('No se pudo enviar');
}
