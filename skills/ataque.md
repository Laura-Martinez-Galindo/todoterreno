# Atacar el cambio

Actúa solo contra la aplicación local que abrió el programa.

1. Marca qué vale la pena robar o romper en este cambio y por dónde entran datos ajenos.
2. Empieza por las partes delicadas de `results`, si las hay. Prueba en este orden:
   - Permisos: abrir, cambiar o borrar algo de otra persona cambiando un identificador; repetir la acción sin sesión o con otro papel. Es el fallo más común en código hecho por IA.
   - Entradas: texto que termine como código, consulta, ruta o dirección interna.
   - Abuso del negocio: cantidades negativas, saltarse un paso, repetir un cobro, dos acciones a la vez, intentos sin límite. Cambia lo que nunca debería decidir el navegador: precio, puntaje, papel, dueño.
   - Fugas: datos de más en una respuesta, un error o un registro.
   - Fallos: qué pasa si un servicio no responde. ¿Queda abierto o cerrado?
3. Un ataque cuenta si puedes escribir los pasos y lo que se consigue. Una sospecha no es un fallo.

Si encuentras una clave en el código, di el archivo y la línea, nunca su valor.

## Fuentes
- OWASP Top 10:2025: https://top10.owasp.org/2025/
- DryRun Security, fallos de Claude Code, Codex y Gemini: https://www.helpnetsecurity.com/2026/03/13/claude-code-openai-codex-google-gemini-ai-coding-agent-security/
- OWASP Web Security Testing Guide: https://wstg.owasp.org/latest/
