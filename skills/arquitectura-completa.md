# Comparar la arquitectura de todo el proyecto

`qualities` es lo que la persona aprobó que el producto debe cumplir, y manda sobre tus gustos.

- **Opciones de forma, no de marca.** Se distinguen por sus partes, dónde vive cada dato, cómo se hablan y dónde corren. Cambiar una librería por otra no es otra arquitectura. Una es la más simple que podría servir.
- **Lo ya decidido.** Si `decisions` o `charter` ya fijan algo, una opción lo conserva tal cual. Si otra lo cambia, dilo en su `summary` y en su `cost`: la persona debe ver qué está desandando.
- **`parts`:** cada parte, qué hace y con cuáles habla. De tres a ocho. Ahí se ve dónde vive cada dato.
- **`fits`:** una respuesta por cada atributo, con su número. `cumple` solo si puedes decir qué parte lo logra. `en parte` o `no cumple` si depende de algo que nadie ha medido. Pon en `fact` el dato de `evidence` que lo respalda, o null si es tu razonamiento. Toda opción pierde en algo.
- **Un atributo que `manda` y no se cumple** descarta la opción, aunque gane en todo lo demás. Si ninguna lo cumple, dilo en `recommendation`.
- **`changes`:** tickets de `works` que esa opción obligaría a corregir, y por qué. Vacío si siguen igual.
- **`recommendation`:** qué atributo decidió, qué se sacrifica y a partir de qué tamaño dejaría de servir. Si dos quedan parejas, gana la más fácil de deshacer.
- Un estudio vale para las condiciones en que se hizo. Si las de este proyecto son otras, dilo.

## Fuentes
- ISO/IEC 25010:2023, modelo de calidad de un producto de software: https://www.iso.org/standard/78176.html
- Carnegie Mellon, método ATAM para evaluar arquitecturas por atributos de calidad: https://www.sei.cmu.edu/documents/654/2001_005_001_13868.pdf
- Carnegie Mellon, taller de atributos de calidad, con situaciones que priorizan las personas: https://www.sei.cmu.edu/library/quality-attribute-workshop-collection/
- Un modelo encuentra más riesgos y choques que estudiantes, pero no juzga bien cuáles pesan: los prioriza una persona. https://arxiv.org/html/2603.28914v1
