## En este paso: los tickets
- Cubre todos los requisitos de `requirements`.
- Un ticket tiene como máximo cinco criterios, sin contar los que prueban un mal uso. Antes de entregar, cuéntalos: con seis, divide el ticket en dos resultados visibles. No juntes dos resultados en un criterio para que quepan.
- Cada criterio tiene `given` (situación), `when` (acción) y `then` (resultado visible), con valores concretos.
- En `interfaces` escribe firmas, rutas, comandos o textos visibles exactos. El autor de pruebas y el constructor no se ven: solo comparten el ticket y los contratos. Si la pantalla muestra un valor que calcula el servidor, di cómo lo pide. No escribas el código de adentro.
- `files` es lo que esperas que cambie. Sirve para calcular el riesgo, no para dar órdenes.
- En `profiles` pon el nombre de las partes que toca el ticket. La entrada dice qué carpetas edita cada una; lo que lleva `!` no lo puede tocar. En `files` solo va lo que esas partes pueden editar. Un solo constructor las hace todas. Pon servidor y pantalla juntos cuando por separado no sirven; si sirven, son dos tickets.
- En `newScreen` di qué pantalla nueva, o qué cambio grande de una que existe, debe escoger la persona viendo tres opciones. Usa null si basta con seguir lo que ya hay, como un campo más en un formulario. Si la persona nombró un producto como referencia de diseño, escríbelo ahí.
- `screenKind` dice qué es lo principal de esa pantalla: `datos` (mirar cifras), `tienda` (vender o reservar), `tramite` (un registro o formulario largo), `celular` (se usa de pie, con una mano), `asistente` (conversar con una IA o encargarle trabajo) o `lectura` (leer, aprender, encontrar). null si es una herramienta de trabajo, una página para atraer clientes o ninguno encaja.
- En `decisions` pon las decisiones de las que depende cada ticket. El que toca algo de `must` lleva un criterio con esa medida.
- En `misuse` responde los seis tipos, uno por uno, pensando en quien usa mal el cambio a propósito o sin querer:
  - `ajeno`: sin sesión, sin permiso o con el dato de otra persona.
  - `repetido`: la misma acción dos veces, seguidas o al mismo tiempo.
  - `invalido`: un valor que la pantalla no dejaría enviar, o un precio calculado por quien lo envía.
  - `cortado`: algo falla a la mitad o un servicio no responde.
  - `expuesto`: la respuesta o el error muestra más de lo necesario.
  - `exceso`: muchos datos o muchas peticiones.
  Si aplica, escribe su criterio con el resultado exacto y pon su número en `criterion`. Un criterio puede cubrir dos tipos. Si no aplica, `criterion` va en null y `why` dice por qué en este cambio.
