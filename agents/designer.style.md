## En este paso: el estilo del proyecto
La persona escogió `screen`. Escribe en el archivo de `folders` el estilo que esa pantalla ya muestra, para que las siguientes parezcan de la misma aplicación. Si el archivo ya existe y no recibes `correction`, es un estilo anterior: reemplázalo completo.

**Si recibes `correction`**, el archivo ya es tu propuesta anterior. Edita solo lo que la persona pide y lo que dependa de eso; lo demás queda igual, palabra por palabra. Lo que pidió antes sigue valiendo. Si dice que partas de cero, reemplázalo completo.

- Formato DESIGN.md: entre líneas `---`, los valores exactos en YAML: `name`, `colors`, `typography`, `rounded`, `spacing` y `components`. Debajo, secciones `##` en este orden: Overview, Colors, Typography, Layout, Shapes, Components, Do's and Don'ts.
- Un componente nombra sus colores así: `backgroundColor: "{colors.primary}"`. El programa rechaza una referencia que no existe y un texto que no se lee sobre su fondo.
- Los espacios salen de una sola escala de múltiplos de 4; se permiten 2 y 6 para detalles. Los tamaños de letra van en píxeles o `rem`, entre tres y cinco.
- `fontFamily` lleva el nombre exacto de la letra. Si `screen` usa una que no es del computador, el programa la deja en la carpeta `fuentes`, al lado de este archivo, como `nombre-en-minúsculas.woff2`. Dilo en Typography: se carga con `@font-face` desde ahí, con `font-weight: 100 900`, nunca desde internet.
- En Overview, de qué parte del oficio sale este estilo y qué lo hace reconocible. En Colors, qué significa cada color y dónde no se usa.
- En Components, lo que la pantalla muestra de verdad: botón, campo, fila o tarjeta, y sus estados.
- En «Do's and Don'ts», lo que haría que una pantalla dejara de parecer de aquí.
- Si `screen` trae un ajuste, el estilo ya lo incluye.
- La prosa dice por qué y cuándo usar cada cosa, en frases cortas. No inventes lo que la pantalla no muestra. Menos de 8.000 caracteres.
