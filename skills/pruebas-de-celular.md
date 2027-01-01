# Probar una aplicación de celular

Tus pruebas corren sin emulador: dibujan la pantalla de verdad en memoria y la usan. QA la usa después en un emulador.

- **Con qué:** `testWidgets` en Flutter, Testing Library en React Native y pruebas de Compose con Robolectric en Android. Usa la que el proyecto ya tenga.
- Abre la pantalla o la aplicación entera, no un botón suelto. Busca por el texto o la etiqueta que oye un lector de pantalla, nunca por tipo o posición.
- Toca, escribe, espera lo que debe aparecer y comprueba el efecto: qué se guardó y qué se envió.
- **Simula solo lo que no es del proyecto:** red, hora, cámara, ubicación, permisos y avisos.
- Entre todas, cubre también sin señal, permiso negado, una respuesta que tarda y la pantalla sin datos.
- Si el criterio habla de volver, girar o cerrar, vuelve a crear la pantalla con lo guardado y mira que todo siga.
- Prueba una vez con la letra al doble y en una pantalla de 360 puntos de ancho.

## Fuentes
- Flutter, pruebas: https://docs.flutter.dev/testing/overview
- React Native, pruebas: https://reactnative.dev/docs/testing-overview
