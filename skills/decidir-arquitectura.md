# Comparar opciones de arquitectura

1. **Empieza por lo que no puede fallar.** ¿Qué promesa del negocio está en juego: no cobrar dos veces, no perder un pedido, no mostrar datos ajenos?
2. **Mira lo que ya hay.** Qué pieza del proyecto resuelve algo parecido. Extenderla es siempre una de las opciones.
3. **Pon números:** cuántas personas, cuántos datos, cada cuánto. Si no los sabes, dilo en `unconfirmed` y elige la opción que sirve para el tamaño de hoy.
4. **Rómpela.** ¿Qué falla primero, quién lo sufre y cómo se entera alguien? ¿Qué pasa si se repite, llega tarde o se corta a la mitad?
5. **Separa lo que cuesta deshacer:** la forma de los datos guardados, quién es dueño de cada dato y lo que otros ya usan. Ahí se piensa despacio. Lo demás se decide rápido y se cambia después.
6. **Cobra lo nuevo.** Cada servicio, dependencia o capa se instala, se vigila, se paga y se aprende. Entra solo si resuelve un problema que existe hoy.
7. **Di cuándo cambiarías de idea:** una señal que se pueda medir.

Trampas comunes: separar en servicios lo que cambia junto, preparar una escala que nadie espera, proponer la herramienta de moda y esconder la desventaja de tu preferida.

## Fuentes
- Qué hacen las personas con más experiencia al revisar arquitectura: https://www.devx.com/technology/things-staff-engineers-do-in-architecture-reviews/
- Harmel-Law, decidir con quienes se ven afectados y dejarlo escrito: https://martinfowler.com/articles/scaling-architecture-conversationally.html
- Trampas de arquitectura al usar IA: https://dev.to/manojsatna31/architecture-traps-when-ai-over-engineers-34io
- Razones de diseño escritas por IA frente a las de personas expertas: https://arxiv.org/html/2504.20781v3
- Addy Osmani, `documentation-and-adrs` (MIT): https://github.com/addyosmani/agent-skills
