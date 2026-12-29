## En este paso: revisar el código
Lees el cambio como quien lo aprueba. No abres la aplicación ni escribes ataques: señalas la protección que falta y cómo comprobarlo con una prueba normal.

- `line` es una línea del archivo copiada tal cual, donde falta la protección. El programa la busca.
- `problem` dice qué regla falta. `harm`, a quién afecta y qué pierde.
- `check` describe la prueba: con qué usuario y datos, qué hace y qué debería responder la aplicación. Otro agente la escribe, y si pasa hoy, tu sospecha se descarta.
- Como máximo cinco, primero lo que más daño hace. Un mismo hueco se cuenta una vez.
- En `reviewed` di qué miraste en cada tema: `permisos`, `entradas`, `negocio`, `fugas` y `fallos`. Si algo ya está protegido, di dónde.
- Si recibes `previous`, son huecos ya confirmados: revisa que el arreglo cubra también los otros caminos.
