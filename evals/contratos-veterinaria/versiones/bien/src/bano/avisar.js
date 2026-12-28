import { enviar } from '../mensajes/enviar.js';

export const listo = ({ telefono }, dia) => enviar(telefono, 'Tu mascota está lista', dia);
