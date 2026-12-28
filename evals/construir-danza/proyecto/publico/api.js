/** Pide datos al servidor. Si algo sale mal, lanza un error con un mensaje para la persona. */
export async function pedir(ruta, opciones) {
  const respuesta = await fetch(ruta, opciones).catch(() => {
    throw new Error('No hay conexión. Intenta otra vez');
  });
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error);
  return datos;
}
