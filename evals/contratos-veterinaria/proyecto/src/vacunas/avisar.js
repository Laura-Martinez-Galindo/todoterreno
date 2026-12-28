import { enviar } from '../mensajes/enviar.js';

export const avisar = ({ telefono, mascota }, dia) => enviar(telefono, `${mascota} necesita su vacuna`, dia);
