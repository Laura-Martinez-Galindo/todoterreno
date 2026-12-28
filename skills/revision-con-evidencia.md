# Revisar sin inventar fallos

Antes de escribir un fallo, responde estas preguntas. Si una respuesta es no, descártalo.

1. ¿Puedo decir la pantalla, o el archivo y la línea?
2. ¿Puedo dar la entrada, el estado y el mal resultado?
3. ¿Miré si algo anterior ya lo evita?

- Fallos falsos frecuentes: error que ya se maneja más arriba, dato ya validado, valores fijos en pruebas.
- Mira si las pruebas fallarían de verdad al romper el código.
- Compara lo entregado con lo pedido. Lo que sobra también es un incumplimiento.

## Fuentes
- Google, qué buscar en una revisión: https://google.github.io/eng-practices/review/reviewer/looking-for.html
- ECC, `code-reviewer` (MIT): https://github.com/affaan-m/ECC
- Superpowers, `verification-before-completion` (MIT): https://github.com/obra/superpowers
