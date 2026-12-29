# Servidor y datos

- **Datos de afuera:** valídalos donde entran, con tipo, rango y formato. Adentro confía en ellos.
- **Permisos:** se comprueban en cada operación. Lo que oculta la pantalla no cuenta.
- **El servidor decide:** precio, saldo, cupo y estado se calculan aquí, nunca se reciben ya calculados.
- **Todo o nada:** una operación que cambia varios datos no puede quedar a medias.
- **Dos a la vez:** si lees, decides y guardas, otra petición puede entrar en medio. Usa lo que ofrezca el sistema de datos: transacción, condición al guardar o turno.
- **La misma petición dos veces:** la segunda no cobra, no crea ni descuenta de nuevo.
- **Otro servicio:** cada llamada tiene un tiempo máximo y una respuesta prevista para cuando no contesta.
- **Guardar y avisar afuera:** puede cortarse en medio. Guarda también el aviso pendiente, para enviarlo después; enviarlo dos veces no puede duplicar nada.
- **Errores:** con el formato que ya usa el proyecto. Dicen qué pasó sin mostrar datos internos.
- **Migraciones:** lo que ya está guardado debe seguir sirviendo.

## Fuentes
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- Addy Osmani, `api-and-interface-design` (MIT): https://github.com/addyosmani/agent-skills
- Fallos en las uniones de aplicaciones hechas por agentes: https://www.vals.ai/blogs/multi-agent-vibe-code-bench
