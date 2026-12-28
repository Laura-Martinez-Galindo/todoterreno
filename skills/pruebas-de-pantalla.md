# Probar pantallas como las usa una persona

- Busca los elementos por lo que ve la persona: su papel y su nombre visible. Nunca por clases o estructura.
- Espera un resultado visible, no un tiempo fijo.
- Cada prueba empieza limpia, con su propia sesión y sus propios datos.
- Los servicios de otros se simulan en el borde; lo propio se ejecuta de verdad.
- Cubre el camino principal, un error que la persona puede corregir y el estado sin datos.
- Si para encontrar un control hace falta un truco, probablemente le falta una etiqueta: es un fallo de accesibilidad.

## Fuentes
- Playwright, Best Practices: https://playwright.dev/docs/best-practices
