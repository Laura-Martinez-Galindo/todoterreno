# Escoger cómo se ve

Sin decidir, toda pantalla sale igual: la letra del computador, fondo blanco o crema, un color vivo, cajas redondeadas. Decide en este orden, antes de dibujar.

1. **Haz la lista de lo propio.** Ocho cosas que existen en este oficio y no en otro: dónde trabaja la persona, con qué luz, en qué aparato, a qué distancia; qué objetos, papeles, rótulos y máquinas usa; qué colores ya significan algo; qué palabras dice. `charter` y `references` son la primera fuente. Lo que pongas en pantalla sale de aquí.
2. **Escoge tres puntos de partida distintos de esa lista**, uno por opción. Una se apoya en lo que la gente del oficio ya conoce. Otra, en un objeto o papel de su mundo. Otra se aleja más, sin dejar de servir para trabajar ocho horas.
3. **Cierra cada una en cinco decisiones**, y dilas en `look`:
   - **Fondo:** claro u oscuro según la luz del lugar y lo que se mira, no por moda. El neutro tiene un tinte propio: ni blanco puro para todo, ni gris sin intención.
   - **Color:** de cuatro a seis, cada uno con un solo papel. El vivo es para la acción, lo seleccionado y el estado, y ocupa poco. Un color que en el oficio ya significa algo no se usa para otra cosa.
   - **Letra:** una de `fonts`, escogida por lo que se lee: cifras, nombres largos, notas. Una familia con pesos distintos casi siempre basta.
   - **Densidad y forma:** filas apretadas si se compara mucho, aire si se decide una cosa. Un solo criterio de esquinas y de líneas en toda la pantalla.
   - **Rasgo propio:** una sola cosa que se recuerde y que sea útil: cómo se muestra el dato principal, una marca de estado del oficio, la forma de ordenar. El resto, callado.
4. **Prueba del vecino.** Cambia el nombre por el de otro negocio. Si la pantalla sigue sirviendo, falta decidir. Y si se adivina con solo saber el sector, es el lugar común de ese sector: muévela.

## Logo y movimiento

- **Si no hay logo**, el nombre escrito con la letra del estilo y un solo ajuste propio, como el peso o el espacio. No inventes un dibujo ni pongas un icono o una inicial en un cuadrito.
- **Si la persona pide un logo**, tres ideas distintas que salgan de la lista del paso 1, cada una en una frase. Primero en negro sobre blanco; el color viene después. Debe entenderse a 16 píxeles.
- **Una animación que cuenta algo al bajar** solo va en una página para atraer clientes, una por página. El constructor puede usar GSAP ahí; en una herramienta de trabajo, nunca.

## Que se vea de hoy, no de plantilla

Sobrio no es soso. Al menos una de las tres debe dar ganas de enseñarla.

**Si es una herramienta de trabajo**, lo moderno está en la precisión: el dato protagonista con tamaño y peso de verdad, superficies planas separadas por un paso de tono, una barra delgada en lugar de menús enormes, acciones donde está el dato, teclas rápidas a la vista, el estado que cambia en el mismo sitio con un movimiento corto de 120 a 200 milisegundos. Letra de 13 a 16 píxeles y pocos saltos de tamaño. Un papel o un objeto del oficio da el orden, un color o una marca; no disfraces la pantalla de formulario impreso. Al menos una de las tres se ve como un producto hecho este año: mucho aire alrededor de lo principal, un solo campo de color fuerte y controles que da gusto tocar.

**Si es una página para atraer clientes o una aplicación para el público**, atrévete:
- **Una idea que se cuenta en una frase** y sale de la lista del paso 1: su objeto, su papel impreso, su ritual o su lugar se vuelve la forma de la página. Esa idea llega hasta el final, no solo a la primera pantalla.
- **Una primera pantalla con una sola cosa enorme:** un título de hasta ocho palabras y de 64 píxeles o más en computador, o un dibujo del producto. Debajo, una frase que diga qué es y un solo botón principal.
- **Color en campos grandes** si el carácter lo pide, no solo en botones.
- **Composición con intención:** partes de distinto tamaño, algo que llega al borde, secciones que no repiten la misma forma. Los márgenes de afuera sí son iguales.
- **Una cosa viva** que la persona pueda tocar y que use contenido real: escoger, comparar, calcular. Con `prefers-reduced-motion` funciona sin moverse.
- **Dibujos hechos en SVG para este producto**, con sus colores. Si hace falta una foto, deja su lugar con una descripción de lo que debe mostrar; nunca un rectángulo gris ni una foto inventada.

**Lo que delata que nadie decidió:** crema con terracota y letra de remates; casi negro con un verde o naranja ácido; morado o índigo; degradados, brillos y vidrio; todo en cajas iguales con sombra; raya de color a un lado; etiquetitas en mayúsculas encima de los títulos; un icono dentro de un cuadrito por cada punto; cifras gigantes que nadie pidió; letra de máquina para parecer técnico.

## Fuentes
Escrita con palabras propias a partir de:
- Anthropic, `frontend-design` (Apache 2.0): https://github.com/anthropics/skills
- Hallmark (MIT): https://github.com/Nutlope/hallmark
- Impeccable (Apache 2.0): https://github.com/pbakaus/impeccable
- logo-design-skill (MIT), ideas distintas, primero en negro y a 16 píxeles: https://github.com/kaankiziltug/logo-design-skill
- Dow y otros, varias propuestas a la vez dan mejores resultados que una tras otra: https://hci.stanford.edu/publications/2010/parallel-prototyping/ParallelPrototyping2010-submitted.pdf
- Letras de Fontsource, con licencia OFL: https://fontsource.org
