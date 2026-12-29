# Pruebas de mal uso

Cada criterio que nombra `misuse` tiene tres comprobaciones: lo indebido no se logra, nada guardado cambió y el uso normal sigue funcionando. Sin la tercera, bloquear a todo el mundo pasaría la prueba.

**Solo lo que el criterio fija.** Si se te ocurre otro abuso y el ticket no dice qué debe pasar, no lo pruebes: una solución correcta podría responder distinto y tu prueba la rechazaría. Escríbelo en `summary` para que el planificador lo decida.

- **`ajeno`:** crea dos personas. Una intenta leer, cambiar y borrar lo de la otra, por cada entrada que nombre `interfaces`. Repite sin sesión. Si el ticket lo dice, un dato ajeno responde igual que uno que no existe.
- **`repetido`:** haz la acción dos veces seguidas y también dos a la vez, con `Promise.all`, antes de que la primera termine. Comprueba el total guardado, no solo las respuestas. No importa cuál de las dos gana.
- **`invalido`:** llama a la entrada real, sin pasar por la pantalla. Prueba cero, negativo, decimal, enorme, vacío, texto en lugar de número y un precio o permiso puesto por quien llama.
- **`cortado`:** haz que falle la operación que nombra el criterio, y solo esa: si habla de guardar, no hagas fallar también la lectura. No debe quedar a medias ni decir que salió bien. Después, el mismo intento funciona.
- **`expuesto`:** compara los nombres de los campos de la respuesta con los que promete `interfaces`. Busca también datos ajenos dentro del mensaje de error.
- **`exceso`:** pide más del tope que diga el ticket y comprueba que se respeta. No midas tiempos ni satures nada.

Son pruebas normales de este proyecto, con datos inventados y en este computador.

## Fuentes
- OWASP, casos de abuso como criterios de aceptación: https://cheatsheetseries.owasp.org/cheatsheets/Abuse_Case_Cheat_Sheet.html
- Snyk, una prueba con datos ajenos por cada tipo de recurso: https://snyk.io/blog/ai-coding-agents-broken-access-control/
- 26 de 30 cambios de tres agentes tenían al menos un hueco: https://www.helpnetsecurity.com/2026/03/13/claude-code-openai-codex-google-gemini-ai-coding-agent-security/
- 434 fallas en código hecho con IA; consumo sin límite fue la más común: https://cybersecuritynews.com/what-434-ai-generated-vulnerabilities-reveal-about-secure-software-development/
