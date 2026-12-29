let cola = Promise.resolve();

async function aplicar(almacen, { codigo, clienta, valor }) {
  const bono = await almacen.leer(codigo);
  let error = null;
  if (typeof valor !== 'number' || valor % 1 !== 0 || valor < 1) error = 'valor';
  else if (bono?.clienta !== clienta) error = 'no-existe';
  else if (bono.saldo < valor) error = 'sin-saldo';
  if (error !== null) return { error, saldo: null };
  bono.saldo -= valor;
  return almacen.guardar(bono).then(() => ({ error: null, saldo: bono.saldo }), () => ({ error: 'intenta-otra-vez', saldo: null }));
}

/** Todos los canjes pasan en fila. */
export async function canjear(almacen, pedido) {
  const resultado = cola.then(() => aplicar(almacen, pedido));
  cola = resultado.catch(() => null);
  return resultado;
}
