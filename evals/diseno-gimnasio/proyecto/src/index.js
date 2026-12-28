import { createServer } from 'node:http';

createServer((_, respuesta) => respuesta.end('Gimnasio')).listen(3000);
