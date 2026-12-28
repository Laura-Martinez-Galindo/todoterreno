# Atacar un cambio

Prueba en este orden:

- **Permisos** (`permisos`): abrir, cambiar o borrar algo de otra persona cambiando un identificador; repetir la acción sin sesión, con otro papel o después de salir. Es el fallo más común en código hecho por IA.
- **Entradas** (`entradas`): texto que termine como código, consulta, ruta de archivo o dirección interna. También por los campos ocultos y la dirección.
- **Negocio** (`negocio`): cantidades negativas, saltarse un paso, repetir un cobro o un cupón, dos acciones a la vez, intentos sin límite. Cambia lo que el navegador nunca debería decidir: precio, puntaje, papel, dueño. Con `enviar`, mándalo cambiado: cero, negativo y enorme.
- **Fugas** (`fugas`): datos de más en una respuesta, una página, un error o la consola.
- **Fallos** (`fallos`): una dirección rara, un dato que falta, un servicio que no responde. ¿Se cae para todos? ¿Queda abierto o cerrado? Al final, porque puede cerrar la aplicación: manda un formulario y corta a la mitad con `cut`, sin haber entrado.

Antes de decir `resisted`, prueba al menos dos variantes. Antes de decir `broke`, repítelo desde cero.

Si encuentras una clave, di el archivo y la línea, nunca su valor.

## Fuentes
- OWASP Top 10:2025: https://top10.owasp.org/2025/
- OWASP Web Security Testing Guide: https://wstg.owasp.org/latest/
- DryRun Security, fallos de Claude Code, Codex y Gemini: https://www.helpnetsecurity.com/2026/03/13/claude-code-openai-codex-google-gemini-ai-coding-agent-security/
- Shannon, «sin ataque demostrado no hay reporte» (AGPL, solo la idea): https://github.com/KeygraphHQ/shannon
- ECC, `security-bounty-hunter` (MIT): https://github.com/affaan-m/ECC
