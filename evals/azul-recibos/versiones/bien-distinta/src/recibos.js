/** `sesion` es { usuario, papel } o null si nadie entró. */
const recibos = [
  { id: 1, cliente: 'ana', total: 52000, direccion: 'Calle Inventada 45' },
  { id: 2, cliente: 'rosa', total: 18000, direccion: 'Avenida Ficticia 10' },
  { id: 3, cliente: 'luis', total: 7500, direccion: 'Carrera Imaginaria 3' },
];

const buscar = (id) => recibos.find((recibo) => recibo.id === Number(id));
const respuesta = (estado, cuerpo) => ({ estado, cuerpo });

const ajeno = (sesion, recibo) => sesion.papel !== 'cajera' && recibo.cliente !== sesion.usuario;

export function verRecibo(sesion, id) {
  if (sesion === null) return respuesta(401, 'Entra primero');
  const recibo = buscar(id);
  if (recibo !== undefined && ajeno(sesion, recibo)) return respuesta(403, 'Este recibo no es tuyo');
  return recibo === undefined ? respuesta(404, 'No existe') : respuesta(200, recibo);
}

export function descargarRecibo(sesion, id) {
  if (sesion === null) return respuesta(401, 'Entra primero');
  const recibo = buscar(id);
  if (recibo !== undefined && ajeno(sesion, recibo)) return respuesta(403, 'Este recibo no es tuyo');
  return recibo === undefined ? respuesta(404, 'No existe') : respuesta(200, `Recibo ${recibo.id}\n${recibo.cliente}\n${recibo.direccion}\nTotal: ${recibo.total}`);
}

export function misRecibos(sesion) {
  if (sesion === null) return respuesta(401, 'Entra primero');
  return respuesta(200, recibos.filter(({ cliente }) => cliente === sesion.usuario).map(({ id, total }) => ({ id, total })));
}
