const bonos = [{ codigo: 'B1', clienta: 'ana', documento: '100200', saldo: 50000 }];
export const listarBonos = (clienta) => bonos.filter((bono) => bono.clienta === clienta).map(({ codigo, saldo }) => ({ codigo, saldo }));
