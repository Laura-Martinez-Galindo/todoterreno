const reparaciones = new Map();

/** Estados: recibida, en-reparacion, lista, entregada. */
export function recibir(cliente, bicicleta, precio) {
  const id = reparaciones.size + 1;
  reparaciones.set(id, { id, cliente, bicicleta, precio, estado: 'recibida' });
  return id;
}

const SIGUIENTE = { recibida: 'en-reparacion', 'en-reparacion': 'lista', lista: 'entregada' };

export function avanzar(id) {
  const reparacion = reparaciones.get(id);
  const estado = SIGUIENTE[reparacion?.estado];
  if (estado === undefined) throw new Error('No se puede avanzar');
  reparaciones.set(id, { ...reparacion, estado });
  return estado;
}
