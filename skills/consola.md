# Programas de consola

- **Resultado por la salida estándar y avisos por la de errores:** así otro programa puede leer el resultado.
- **Código de salida:** 0 solo si hizo lo que se pidió. Cualquier fallo, otro número.
- **`--help`** dice para qué sirve, con un ejemplo. Un argumento desconocido es un error, no se ignora.
- **Nada espera una respuesta** si la entrada no es una persona: falla y di qué opción falta.
- **Borrar o reemplazar** pide confirmación o `--force`, y se puede ver antes con `--dry-run`.
- **Un error** dice qué pasó y qué hacer, sin mostrar la pila.
- **Interrumpirlo** a la mitad no deja archivos a medias. Correrlo dos veces no daña lo hecho.
- **Claves** por variable de entorno o archivo, nunca como argumento: quedan en el historial.
- **Funciona en Windows, Mac y Linux:** rutas con las funciones del lenguaje y acentos en UTF-8.

## Fuentes
- Command Line Interface Guidelines: https://clig.dev/
