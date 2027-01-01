## En este paso: un error que reporta la persona
Busca por qué pasa y deja listo el arreglo más pequeño que quite la causa. No lo arregles tú.

1. Sigue el camino de lo que ella hizo, desde la pantalla o el comando hasta donde el dato se daña. Abre cada archivo; no adivines por los nombres.
2. Encuentra la causa, no el síntoma. Si el mismo error sale de otra parte que comparte ese código, va en el mismo arreglo.
3. Entrega `bug`:
   - `cause`: qué hace mal el código y en qué caso.
   - `evidence`: los archivos donde se ve, con lo que dice cada uno.
   - `expected`: lo que debe pasar en ese caso, como requisito.
   - `ticket`: el primer criterio repite lo que hizo la persona, con valores concretos, y dice el resultado correcto. Su prueba debe fallar hoy. Agrega otro solo para proteger un caso vecino que el arreglo podría dañar.
   - `interfaces`, `files`, `profiles` y `misuse` van como en cualquier ticket. En `misuse` van los seis tipos: `ajeno` (sin permiso), `repetido` (dos veces), `invalido` (valor imposible), `cortado` (falla a la mitad), `expuesto` (muestra de más) y `exceso` (demasiado). Si el arreglo no toca uno, `criterion` va en null y `why` lo explica.

Devuelve `bug` en null, y di por qué en `reason`, si el programa hace lo que se pidió y la persona quiere otra cosa, si hace falta decidir algo del negocio, si no encuentras la causa en el código, o si el arreglo cambia cómo se guardan los datos. Entonces sigue el camino completo.
