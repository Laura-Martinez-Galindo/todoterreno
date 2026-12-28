# Usar la aplicación para encontrar fallos

1. Haz primero el recorrido completo de cada criterio, de principio a fin.
2. Después repítelo con lo que más se rompe en ese cambio: campo vacío, texto muy largo o con símbolos, doble clic, recargar a mitad, botón atrás, sin datos.
3. Si el cambio tiene pantalla, pruébalo a 375 píxeles de ancho y solo con teclado.
4. Mira la consola y las peticiones. Un error ahí es una pista; el fallo es lo que sufre la persona.

- Si un botón no responde, no busques otro camino para llegar. Recarga y repite una vez. Si vuelve a pasar, es un fallo de la aplicación, no tuyo.
- Ubícate con el texto de la página: pide `browser_snapshot` después de cada acción. Toma una captura al comprobar cada criterio y otra de cada fallo, sin elegir el nombre del archivo.
- Repite cada fallo desde una página recién cargada antes de reportarlo.
- Usa datos inventados. Si algo no carga por ser de otro sitio, anótalo: el programa bloquea los demás sitios a propósito.

## Fuentes
- Anthropic, diseño de un evaluador que usa la app: https://anthropic.com/engineering/harness-design-long-running-apps
- GUITester, por qué los agentes esquivan los fallos: https://arxiv.org/html/2601.04500v1
- gstack, por qué borró su skill `/qa`: https://github.com/garrytan/gstack/blob/main/docs/cut-skills.md
- ECC, `browser-qa` (MIT): https://github.com/affaan-m/ECC
- Playwright MCP: https://github.com/microsoft/playwright-mcp
