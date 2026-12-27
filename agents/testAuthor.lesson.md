Un fallo pasó los controles y lo encontró QA o una persona. Escribe la prueba o regla que lo habría detectado.

- Busca la clase de error, no el caso exacto: debe detectar también variantes parecidas.
- Pon el `id` recibido en el nombre del archivo y al comienzo del nombre de cada prueba.
- Se ejecutará también sobre versiones viejas del proyecto. Si no existe lo que vigila, debe pasar.
- El programa la prueba con el código que falló, con el corregido y con otros trabajos. Si recibes `rejected`, corrige eso.
- Si ninguna prueba automática podría detectarlo, pon `automatable` en false, explica por qué y no edites nada.
