# Diseñar pruebas que encuentren fallos

Antes de escribir cada prueba, di qué error concreto la haría fallar. Si no puedes nombrarlo, sobra.

- **Bordes:** prueba justo antes, en y después de cada límite del criterio. También vacío, uno, repetido, acentos y negativos cuando el criterio los alcance.
- **Resultado esperado a mano:** escribe el valor (`45000`), no la fórmula que lo calcula.
- **Efecto completo:** si algo se rechaza, comprueba también que nada cambió.
- **Lo real:** ejecuta el código del proyecto de verdad. Simula solo lo que está fuera de él: hora, red, correo, pagos. Copia la respuesta simulada de la documentación o de un contrato.
- **Independientes:** ninguna depende del orden, de la hora real ni de los datos de otra.
- **El nivel más barato que demuestre el criterio:** función, módulo o aplicación completa.

No compruebes detalles que alguien podría cambiar sin romper nada: orden interno, nombres privados, cuántas veces se llamó a una función, frases que el ticket no fija.

Al terminar, imagina dos soluciones equivocadas que pasarían tus pruebas, por ejemplo con `>` en vez de `>=`. Si existen, falta un caso.

## Fuentes
- Matt Pocock, `tdd` (MIT): https://github.com/mattpocock/skills
- Superpowers, `writing-good-tests` (MIT): https://github.com/obra/superpowers
- gstack, `test-audit` (MIT): https://github.com/garrytan/gstack
- STING, qué dejan pasar las pruebas de SWE-bench: https://arxiv.org/html/2604.01518v1
- Ham Vocke, The Practical Test Pyramid: https://martinfowler.com/articles/practical-test-pyramid.html
