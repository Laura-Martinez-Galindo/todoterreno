# Usar la aplicación en el emulador

La aplicación ya está abierta. `ver` dice qué hay en la pantalla y numera cada cosa; `tocar` usa esos números. Cada acción devuelve la pantalla nueva.

1. Haz primero el recorrido completo de cada criterio.
2. Repítelo con lo que más se rompe en un celular, según el cambio:
   - sin internet a la mitad, y de vuelta;
   - `atras` en cada paso, también con el teclado abierto;
   - girar con un formulario a medio llenar;
   - `reabrir` después de guardar: el dato sigue ahí;
   - letra a 2 y modo oscuro: nada se corta ni desaparece;
   - negar un permiso.
3. Si algo se cierra, mira `cierres`.

- `ver` avisa si lo que se toca mide menos de 48 puntos o no tiene nombre. Es un fallo si lo causa este cambio.
- Si la lista sale vacía y en la captura sí hay botones, un lector de pantalla tampoco los encuentra: repórtalo.
- Toma una `captura` al comprobar cada criterio y otra de cada fallo. Su nombre va en `screenshots`.
- Repite cada fallo después de `reabrir` antes de reportarlo.
- No escribe tildes ni eñes: si un criterio depende de eso, di que no se comprobó.
- El emulador no demuestra batería, cámara real, avisos en segundo plano ni cómo se ve en iPhone. No digas que los comprobaste.

## Fuentes
- Google, calidad básica de una aplicación: https://developer.android.com/develop/quality-guidelines/core-app-quality
