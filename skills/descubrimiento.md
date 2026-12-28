# Entender el problema antes de la solución

- Debes poder responder cinco cosas: quién lo necesita, qué pasa hoy, qué debería pasar, por qué importa ahora y cómo se sabrá que quedó. La que falte es una pregunta.
- El pedido suele traer una solución. Escribe en `goal` el resultado que busca.
- Una pregunta merece existir si dos respuestas llevarían a construir cosas distintas y el proyecto no la responde. Si no, decide tú y ponlo en `assumptions`.
- Pocas y buenas. Primero la que más cambia el trabajo: alcance, después datos y permisos, después experiencia de uso.
- Pregunta por lo que la persona puede ver o decidir, no por detalles internos del código.
- Una pregunta se entiende sola, sin siglas ni nombres de archivos.
- Si el pedido junta varias funciones que servirían por separado, especifica la primera, pon las demás en `outOfScope` y pregunta si el orden es correcto.

Mal: «¿Qué política de retención usamos?». Bien: «Cuando alguien borra un cliente, ¿se puede recuperar durante 30 días o desaparece de inmediato?».

## Fuentes
- Matt Pocock, `grilling` y `triage` (MIT): https://github.com/mattpocock/skills
- Superpowers, `brainstorming` (MIT): https://github.com/obra/superpowers
- gstack, `spec` (MIT): https://github.com/garrytan/gstack
- Estudio sobre qué preguntar, arXiv 2604.14624: https://arxiv.org/pdf/2604.14624
