import { minutos } from './horas.js';

const libre = (una, otra) => una.sala !== otra.sala || minutos(una.hasta) <= minutos(otra.desde) || minutos(otra.hasta) <= minutos(una.desde);

export const reservar = (agenda, nueva) => {
  let error = null;
  if (minutos(nueva.desde) >= minutos(nueva.hasta)) error = 'horario';
  else if (!agenda.every((otra) => libre(nueva, otra))) error = 'ocupada';
  return { error, agenda: error ? structuredClone(agenda) : agenda.concat({ ...nueva }) };
};
