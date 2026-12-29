/** Envía un correo por el servicio externo. Falla si no responde. */
export async function enviarCorreo(para, texto) {
  const respuesta = await fetch('https://correo.example/enviar', { method: 'POST', body: JSON.stringify({ para, texto }) });
  if (!respuesta.ok) throw new Error('El correo no salió');
}
