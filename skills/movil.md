# Aplicaciones de celular

- **El sistema la cierra cuando quiere.** Lo que la persona escribía y dónde iba sobreviven a girar, recibir una llamada y volver horas después.
- **Sin señal:** se ve lo último guardado y se dice qué falta por enviar. Un envío que se repite al volver la señal no cobra ni crea dos veces.
- **Permisos:** solo los que hacen falta, pedidos al usar la función y no al abrir. Si dice que no, el resto sigue sirviendo.
- **Atrás** hace lo que la persona espera en cada pantalla, también con el teclado o una hoja abierta.
- **Lo que se toca** mide 48 puntos o más y tiene nombre para el lector de pantalla. En Flutter, `Semantics` si el control es dibujado; en React Native, `accessibilityLabel` y `accessibilityRole`; en Compose, `contentDescription`.
- **Letra grande y modo oscuro:** nada se corta al doble de tamaño. Usa unidades que crecen con la letra del celular.
- **Los bordes** del aparato, el teclado y las barras no tapan nada: usa los márgenes seguros que da la plataforma.
- **Listas** con el componente que dibuja solo lo visible. Nada pesado en el hilo que pinta la pantalla.
- **Claves y sesión:** la sesión va en el almacén seguro del sistema (Keystore, Keychain), nunca en preferencias. Una clave dentro de la aplicación es pública: va en el servidor.
- **Estados:** cargando, vacío, error con reintento y con datos. Mientras se envía, el botón no responde otra vez.
- La lógica vive fuera de la pantalla, para probarla sin un celular.

## Fuentes
- Google, calidad básica de una aplicación: https://developer.android.com/develop/quality-guidelines/core-app-quality
- Flutter, pruebas: https://docs.flutter.dev/testing/overview
- React Native, pruebas: https://reactnative.dev/docs/testing-overview
