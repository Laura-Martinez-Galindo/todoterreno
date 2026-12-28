import { enviar } from '../mensajes/enviar.js';

export const recordar = ({ telefono, mascota }, dia) => enviar(telefono, `Mañana es la cita de ${mascota}`, dia);
