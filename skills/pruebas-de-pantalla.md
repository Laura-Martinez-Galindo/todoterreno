# Probar pantallas como las usa una persona

- Busca los elementos por lo que ve la persona: su papel y su nombre visible. Nunca por clases o estructura.
- Espera un resultado visible, no un tiempo fijo.
- Cada prueba empieza limpia, con su propia sesión y sus propios datos.
- Los servicios de otros se simulan en el borde; lo propio se ejecuta de verdad.
- Cada criterio que se ve en pantalla lleva su prueba E2E: abre la aplicación completa, hace el recorrido y comprueba el efecto. Si algo se guarda, recarga y mira que siga ahí.
- Entre todas, cubre también un error que la persona puede corregir, el estado sin datos y el recorrido principal a 360 píxeles de ancho.
- Los demás bordes van en pruebas de función: son más rápidas y dicen mejor qué falló.
- Si para encontrar un control hace falta un truco, probablemente le falta una etiqueta: es un fallo de accesibilidad.

## Fuentes
- Playwright, Best Practices: https://playwright.dev/docs/best-practices
