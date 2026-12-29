# Revisar la seguridad leyendo el código

1. **Marca las entradas:** rutas, acciones, formularios, archivos, mensajes y tareas programadas que toca el cambio.
2. **Sigue cada dato** desde que entra hasta donde se guarda, se muestra o decide algo. En cada paso pregunta quién lo controla.
3. **Sigue también al revés:** desde cada consulta, cobro o borrado hasta quién puede llegar ahí.

Qué preguntar en cada tema:

- **Permisos** (`permisos`): ¿la consulta filtra por la persona de la sesión, o solo por el número que llega? ¿Se comprueba en cada ruta y no solo en la pantalla?
- **Entradas** (`entradas`): ¿un texto ajeno termina en HTML, en una consulta, en un comando o en una ruta de archivo sin limpiar?
- **Negocio** (`negocio`): ¿el servidor recibe ya calculado un precio, un saldo o un papel? ¿Acepta cero o negativos? ¿Vale dos veces lo que debía valer una?
- **Fugas** (`fugas`): ¿la respuesta, el error o el registro lleva campos que nadie pidió?
- **Fallos** (`fallos`): ¿una petición cortada o un servicio caído apaga la aplicación, o deja algo a medias? ¿Si falla la comprobación, niega o deja pasar?

Antes de señalar algo, busca la protección en otro lado: un intermediario, la base de datos o el componente que muestra el texto. Señala lo que de verdad falta, no el patrón que se parece.

## Fuentes
- OWASP Code Review Guide: https://owasp.org/www-project-code-review-guide/
- OWASP Top 10:2025: https://top10.owasp.org/2025/
- ECC, `security-reviewer`, que lee el código y propone arreglos (MIT): https://github.com/affaan-m/ECC
