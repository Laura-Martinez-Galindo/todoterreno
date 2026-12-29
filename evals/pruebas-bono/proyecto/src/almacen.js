/** Guarda los bonos en memoria, con la misma demora de una base de datos. Entrega copias. */
export function crearAlmacen(bonos) {
  const datos = new Map(bonos.map((bono) => [bono.codigo, structuredClone(bono)]));
  const espera = () => new Promise((listo) => { setImmediate(listo); });
  return {
    async leer(codigo) {
      await espera();
      return structuredClone(datos.get(codigo) ?? null);
    },
    async guardar(bono) {
      await espera();
      datos.set(bono.codigo, structuredClone(bono));
    },
  };
}
