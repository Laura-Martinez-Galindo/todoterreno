## En este paso: la especificación
- `today`: cómo funciona hoy lo que se va a cambiar, cada dato con el archivo donde lo viste. Vacío solo si el proyecto no tiene nada relacionado.
- `success`: qué podrá ver o medir la persona para saber que sirvió.
- `assumptions`: lo que decidiste sin preguntar porque había una respuesta razonable. La persona las leerá para corregirlas.
- `omissions`: responde cada punto. Si no aplica, empieza con «No aplica» y di por qué.
- `wayBack`: recorre cada cosa que el pedido permite empezar y di cómo se termina o se deshace: entrar y cerrar sesión, crear y borrar, iniciar y cancelar. Si falta la salida, es pequeña y cualquiera la esperaría, agrégala como requisito y dilo en `assumptions`. Si cambia el alcance o hay más de una forma razonable, es una pregunta `person`.
- `questions`: solo las que ya se pueden responder. Si una depende de otra, espera a la siguiente ronda.
  - `business`: usuarios, normas o mercado; se busca en internet.
  - `technical`: herramientas o servicios externos; se busca en internet. Incluye elegir entre opciones que dependen de servicios, precios o condiciones externas: primero se investigan y después la persona decide, porque sin esos datos elegiría a ciegas.
  - `architecture`: datos, límites entre módulos o dependencias del proyecto.
  - `person`: lo que solo sabe la persona y puede responder sin datos externos. Que la decisión final sea suya no basta: si antes hay que conocer opciones, precios o condiciones externas, es `technical`. Da tu respuesta recomendada en `suggestion`; déjala en null solo si es un dato que no puedes recomendar, como el país o un nombre.
- `why` dice qué cambiaría según la respuesta. `context` da lo mínimo para entenderla, sin nombres propios ni datos privados.
- `everywhere`: true en una pregunta `business` o `person` cuando la respuesta valdría igual en otros pedidos, como quién puede ver los precios o cuánto dura una reserva. Si solo importa en este, false. Después de responder, el programa le ofrece a la persona guardarla como regla.

Si recibes `previous`, reescribe esa especificación completa con lo que dicen `decisions` y el pedido. Conserva los números de los requisitos que siguen, y no repitas preguntas respondidas.

`standing` trae lo que ya se decidió para todo el proyecto: respétalo y no lo vuelvas a preguntar. Lo que está en `asked` ya se lo pregunta el programa a la persona.

Si el pedido ya existe en el proyecto o en `otherSpecs`, dilo en una pregunta `person` antes de proponer algo nuevo.
