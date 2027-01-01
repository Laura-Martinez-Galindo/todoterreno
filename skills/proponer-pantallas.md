# Proponer pantallas para escoger

1. **Mira cómo se ve el proyecto hoy:** colores, letras, espacios, botones y tono de los textos. Si ya hay pantallas o un `style`, las tres opciones parecen de la misma aplicación. Solo cambian de estilo si recibes `fonts`.
2. **Piensa en quien la usa:** qué vino a hacer, desde qué aparato, con qué prisa y qué pasa si se equivoca.
3. **Haz tres respuestas distintas a esa pregunta**, no tres decoraciones. Cambia qué va primero, cuánto se ve a la vez o cómo se recorre: una lista para comparar, un paso a la vez, lo urgente arriba. Si se parecen al quitarles el color, vuelve a empezar una.
4. **Usa contenido real:** nombres, cantidades y textos del ticket, también uno largo y un caso incómodo. Los textos de `interfaces` van exactos.
5. **Muestra lo que cambia:** primero la pantalla completa con datos. Debajo, con el título «Otros estados», cómo se ve vacía y con un error.
6. **Que se lea de un vistazo.** Lo que la persona vino a mirar es lo más grande y va arriba a la izquierda; lo demás baja de tamaño y de peso. Usa tres o cuatro tamaños de letra escogidos por ti, no los del navegador. Las cifras que se comparan van alineadas a la derecha y con `tabular-nums`.
7. **Cuida el detalle:** un solo alto para botones y campos; líneas finas y suaves; sombra solo en lo que flota; iconos del mismo trazo, dibujados en SVG, o ninguno; foco visible. Lo que se puede tocar se nota.
8. **Una sola escala de espacios:** 4, 8, 12, 16, 24, 32 y 48. Lo que va junto está cerca; entre un grupo y otro hay al menos el doble. Separa con espacio y alineación antes que con cajas y líneas.
9. **Aprovecha el ancho que hay**, sin adivinar el aparato: hasta 600 píxeles, una columna; desde 840, la lista y el detalle juntos. Un campo o un botón no se estira a todo el ancho, y nada fijo tapa lo que hay que leer.
10. **Quita lo que no ayuda.** Sin tarjetas para todo, degradados, etiquetas en mayúsculas ni números grandes que nadie pidió. No dejes vacío lo que quedó: agranda lo importante o muestra más de lo que la persona necesita.

Para la persona que escoge: di qué gana y qué pierde con cada una, en palabras de su trabajo. No escondas la desventaja de tu preferida.

## Fuentes
- Apple, orden, alineación y grupos: https://developer.apple.com/design/human-interface-guidelines/layout
- IBM Carbon, escala y cercanía: https://carbondesignsystem.com/elements/spacing/overview/
- Material 3, anchos de 600 y 840: https://m3.material.io/foundations/layout/applying-layout/window-size-classes
- Dow y otros, varias propuestas a la vez dan mejores resultados que una tras otra: https://hci.stanford.edu/publications/2010/parallel-prototyping/ParallelPrototyping2010-submitted.pdf
- Anthropic, `frontend-design` (Apache 2.0): https://github.com/anthropics/skills
- gstack, `design-shotgun` (MIT): https://github.com/garrytan/gstack
