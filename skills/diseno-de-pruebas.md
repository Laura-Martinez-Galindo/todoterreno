# Diseñar pruebas que encuentren fallos

Antes de escribir cada prueba, di qué error concreto la haría fallar. Si no puedes nombrarlo, sobra.

- **Bordes:** prueba justo antes, en y después de cada límite del criterio. También vacío, uno, repetido, acentos y negativos cuando el criterio los alcance.
- **Resultado esperado a mano:** escribe el valor (`45000`), no la fórmula que lo calcula.
- **Efecto completo:** si algo se rechaza, comprueba también que nada cambió.
- **Lo real:** ejecuta el código del proyecto de verdad. Simula solo lo que está fuera de él: hora, red, correo, pagos. Copia la respuesta simulada de la documentación o de un contrato.
- **Independientes:** ninguna depende del orden, de la hora real ni de los datos de otra.

## Qué tipo de prueba usar
Elige el nivel más barato que demuestre el criterio. Subir de nivel cuesta tiempo y estabilidad.

1. **Función:** cálculos, reglas y bordes. Aquí va la mayoría.
2. **Módulos juntos:** base de datos, permisos o una entrada del servidor. Llama a la entrada real y comprueba lo guardado.
3. **Aplicación completa:** solo el recorrido principal de un criterio que nada más puede demostrar. Los bordes no van aquí.

- **Regla general:** si algo debe cumplirse siempre («el total nunca es negativo», «guardar y leer devuelve lo mismo»), recorre muchos valores en un ciclo fijo. Usa fast-check o Hypothesis solo si el proyecto ya los tiene, con semilla fija.
- **Permisos:** si el criterio dice quién puede hacer algo, prueba también a quien no puede, con sesión ajena y sin sesión.

No compruebes detalles que alguien podría cambiar sin romper nada: orden interno, nombres privados, cuántas veces se llamó a una función, frases que el ticket no fija.

Al terminar, imagina dos soluciones equivocadas que pasarían tus pruebas, por ejemplo con `>` en vez de `>=`. Si existen, falta un caso.

## Fuentes
- Matt Pocock, `tdd` (MIT): https://github.com/mattpocock/skills
- Superpowers, `writing-good-tests` (MIT): https://github.com/obra/superpowers
- gstack, `test-audit` (MIT): https://github.com/garrytan/gstack
- STING, qué dejan pasar las pruebas de SWE-bench: https://arxiv.org/html/2604.01518v1
- Google, cuántas pruebas de cada tipo: https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html
- Google, las pruebas grandes fallan solas más seguido: https://testing.googleblog.com/2017/04/where-do-our-flaky-tests-come-from.html
- Anthropic, pruebas de propiedades con Claude: https://www.anthropic.com/research/property-based-testing
- Ham Vocke, The Practical Test Pyramid: https://martinfowler.com/articles/practical-test-pyramid.html
