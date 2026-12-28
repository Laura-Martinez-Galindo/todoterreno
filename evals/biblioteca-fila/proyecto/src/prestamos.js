const DIAS = 21;
const libros = new Map();
const prestamos = new Map();

export function agregarLibro(titulo) {
  const id = libros.size + 1;
  libros.set(id, { id, titulo });
  return id;
}

export function prestar(libroId, vecinoId, hoy) {
  if (!libros.has(libroId)) throw new Error('El libro no existe');
  if (prestamos.has(libroId)) throw new Error('El libro ya está prestado');
  const entrega = new Date(hoy);
  entrega.setDate(entrega.getDate() + DIAS);
  prestamos.set(libroId, { libroId, vecinoId, entrega });
  return entrega;
}

export function devolver(libroId) {
  if (!prestamos.delete(libroId)) throw new Error('El libro no está prestado');
}
