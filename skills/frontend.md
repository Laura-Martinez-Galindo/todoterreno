# Pantallas

- **Estados:** cargando, vacío, error, con datos y en curso. Mientras se envía, el botón no se puede pulsar otra vez.
- **Si falla:** se conserva lo que la persona escribió y se puede intentar de nuevo.
- **Sin adivinar:** muestra lo que respondió el servidor. No repitas aquí un cálculo suyo: pídelo.
- **Lo que ya existe:** usa los componentes, colores y espacios del proyecto antes de crear otros. Si trae una librería de componentes, impórtalos: no los vuelvas a dibujar.
- **Sin relleno:** evita etiquetas y descripciones que no hacen falta. Deja que la distribución explique.
- **Accesible:** cada campo con su etiqueta, botones que sean botones, foco visible, uso con teclado y avisos que un lector de pantalla anuncie.
- **Celular:** cabe en 360 píxeles sin moverse de lado, y se puede tocar con el dedo.
- **Textos:** dicen qué pasó y qué puede hacer la persona. El botón nombra la acción, y esa palabra se repite en el aviso.
- La lógica del negocio vive fuera de los componentes. La pantalla no es un control de seguridad.

## Fuentes
- Atlassian, su DESIGN.md hacía que los agentes rehicieran componentes en lugar de importarlos: https://www.atlassian.com/blog/how-we-build/atlassians-design-md-is-here-what-we-learned-testing-portable-design-context-in-practice
- daily.dev, qué instrucciones quitan señales de IA en 1.600 páginas: https://github.com/dailydotdev/slop-bench
- Addy Osmani, `frontend-ui-engineering` (MIT): https://github.com/addyosmani/agent-skills
- Anthropic, `frontend-design` (Apache 2.0): https://github.com/anthropics/skills
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
