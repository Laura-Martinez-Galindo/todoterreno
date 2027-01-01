# Pantallas

- **Estados:** cargando, vacío, error, con datos y en curso. Mientras se envía, el botón no se puede pulsar otra vez.
- **Si falla:** se conserva lo que la persona escribió y se puede intentar de nuevo.
- **Sin adivinar:** muestra lo que respondió el servidor. No repitas aquí un cálculo suyo: pídelo.
- **Lo que ya existe:** usa los componentes, colores y espacios del proyecto antes de crear otros. Si trae una librería de componentes, impórtalos: no los vuelvas a dibujar.
- **Sin relleno:** evita etiquetas y descripciones que no hacen falta. Deja que la distribución explique.
- **Accesible:** cada campo con su etiqueta, botones que sean botones, foco visible, uso con teclado y avisos que un lector de pantalla anuncie.
- **Celular:** cabe en 360 píxeles sin moverse de lado, y se puede tocar con el dedo.
- **Textos:** dicen qué pasó y qué puede hacer la persona. El botón nombra la acción, y esa palabra se repite en el aviso.
- **Movimiento:** solo si explica de dónde salió algo o confirma lo que pasó.
  - Nada en lo que se hace cien veces al día ni en lo que se abre con el teclado.
  - Menos de 300 milisegundos, con salida más corta que la entrada. Empieza rápido y frena (`ease-out`).
  - Solo `transform` y `opacity`. Nunca `transition: all`. Al pasar el cursor, la caja no salta de sitio.
  - Un menú crece desde el botón que lo abrió, y se puede interrumpir.
  - Con `prefers-reduced-motion`, sin desplazamientos.
- **Que aguante contenido real:** prueba un nombre larguísimo, una palabra sin espacios, cero filas y muchas.
  - El texto que va junto a un icono o una foto lleva `min-width: 0`; el icono, `flex-shrink: 0`. Así no se sale ni se aplasta.
  - Cajas con texto: `min-height`, nunca una altura fija. Lo cortado se puede ver completo de algún modo.
  - Pantalla completa en celular: `100dvh`, no `100vh`. Nunca `100vw`.
  - Campos de 16 píxeles o más en celular: con menos, el iPhone agranda toda la página.
- **Acabado:** la esquina de afuera mide lo de adentro más el espacio entre las dos. Un efecto al pasar el cursor va dentro de `@media (hover: hover)`. El trazo de los iconos pesa como la letra de al lado.
- La lógica del negocio vive fuera de los componentes. La pantalla no es un control de seguridad.

## Fuentes
- Atlassian, su DESIGN.md hacía que los agentes rehicieran componentes en lugar de importarlos: https://www.atlassian.com/blog/how-we-build/atlassians-design-md-is-here-what-we-learned-testing-portable-design-context-in-practice
- daily.dev, qué instrucciones quitan señales de IA en 1.600 páginas: https://github.com/dailydotdev/slop-bench
- Addy Osmani, `frontend-ui-engineering` (MIT): https://github.com/addyosmani/agent-skills
- Anthropic, `frontend-design` (Apache 2.0): https://github.com/anthropics/skills
- Emil Kowalski, movimiento en interfaces (MIT): https://github.com/emilkowalski/skills
- Jakub Krehel, `better-layout`, `better-ui` y `better-typography` (MIT): https://github.com/jakubkrehel/skills
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
