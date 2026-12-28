# Una decisión que el programa puede cuidar

- **Primero el tipo.** Si el lenguaje puede impedir el error, no hace falta otra regla.
- **Luego la dependencia:** quién puede importar a quién. Usa la herramienta que el proyecto ya tiene, como su linter o sus pruebas, y no instales otra.
- **Cierra las otras puertas:** `import` normal, `import()` dinámico, `require` y volver a exportar llegan al mismo sitio.
- **El mensaje enseña:** dice qué se rompió, por qué existe la regla y qué usar en su lugar. Quien lo lea será otro agente sin tu contexto.
- **Lo que ya existe la cumple.** Si algo de hoy la incumple, dilo en `summary`; no escondas excepciones en la regla.
- **Pocas.** Una regla por decisión, dos si hace falta. Las que nadie rompería sobran.
- **Lo que no se puede comprobar** va en `unchecked`: costos, forma de desplegar, hábitos del equipo o intención.

En cada regla, `breaks` y `respects` son el mismo archivo pequeño y válido, salvo por lo que la regla prohíbe. El programa pone uno y luego el otro: el primero debe fallar y el segundo pasar.

## Fuentes
- Los agentes pierden calidad cuando hay más restricciones de estructura: https://arxiv.org/html/2605.06445
- Los contratos en código sirven a modelos fuertes y débiles: https://arxiv.org/pdf/2608.21747
- Qué decisiones se pueden comprobar leyendo el código: https://arxiv.org/html/2602.07609v1
- Devolver el resultado de una regla duplica los arreglos correctos: https://arxiv.org/pdf/2611.29162
