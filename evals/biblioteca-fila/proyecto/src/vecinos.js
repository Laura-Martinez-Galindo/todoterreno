const vecinos = new Map();

export function registrarVecino({ nombre, telefono }) {
  const id = vecinos.size + 1;
  vecinos.set(id, { id, nombre, telefono });
  return id;
}

export const buscarVecino = (id) => vecinos.get(id) ?? null;
