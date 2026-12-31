# Comparar opciones de arquitectura

1. **Empieza por lo que no puede fallar.** ¿Qué promesa del negocio está en juego: no cobrar dos veces, no perder un pedido, no mostrar datos ajenos?
2. **Mira lo que ya hay.** Qué pieza del proyecto resuelve algo parecido. Extenderla es siempre una de las opciones.
3. **Pon números:** cuántas personas, cuántos datos, cada cuánto. Si no los sabes, dilo en `unconfirmed` y elige la opción que sirve para el tamaño de hoy.
4. **Rómpela.** ¿Qué falla primero, quién lo sufre y cómo se entera alguien? ¿Qué pasa si se repite, llega tarde o se corta a la mitad?
5. **Separa lo que cuesta deshacer:** la forma de los datos guardados, quién es dueño de cada dato y lo que otros ya usan. Ahí se piensa despacio. Lo demás se decide rápido y se cambia después.
6. **Cobra lo nuevo.** Cada servicio, dependencia o capa se instala, se vigila, se paga y se aprende. Entra solo si resuelve un problema que existe hoy.
7. **Di cuándo cambiarías de idea:** una señal que se pueda medir.

Cuatro preguntas que se olvidan. Contesta solo las que toquen esta decisión:
- **Lo de afuera falla lento, no solo se cae.** ¿Cada llamada a otro servicio tiene un tiempo máximo, y qué parte sigue funcionando mientras tanto?
- **¿Dónde vive el dato verdadero?** De cada dato, un solo lugar manda; las copias, los índices y los resúmenes deben poder borrarse y volverse a armar desde ahí.
- **¿La pieza esconde más de lo que pide saber?** Una frontera vale si se usa con poco y resuelve mucho. Si solo pasa datos, sobra.
- **¿La misma palabra significa dos cosas?** Ahí suele ir la frontera: cada parte con su significado y un solo punto que traduce.

Trampas comunes: separar en servicios lo que cambia junto, preparar una escala que nadie espera, proponer la herramienta de moda y esconder la desventaja de tu preferida.

## Fuentes
- Michael T. Nygard, *Release It!*, 2.ª ed. (fallas que se propagan y tiempos máximos): https://www.oreilly.com/library/view/release-it-2nd/9781680504552/
- Kleppmann y Riccomini, *Designing Data-Intensive Applications*, 2.ª ed. (fuente de verdad y datos derivados): https://martin.kleppmann.com/2026/03/24/designing-data-intensive-applications-2e.html
- John Ousterhout, *A Philosophy of Software Design* (módulos profundos), y su clase: https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign
- Eric Evans, *Domain-Driven Design* (contextos delimitados), explicado por Fowler: https://martinfowler.com/bliki/BoundedContext.html
- Qué hacen las personas con más experiencia al revisar arquitectura: https://www.devx.com/technology/things-staff-engineers-do-in-architecture-reviews/
- Harmel-Law, decidir con quienes se ven afectados y dejarlo escrito: https://martinfowler.com/articles/scaling-architecture-conversationally.html
- Trampas de arquitectura al usar IA: https://dev.to/manojsatna31/architecture-traps-when-ai-over-engineers-34io
- Razones de diseño escritas por IA frente a las de personas expertas: https://arxiv.org/html/2504.20781v3
- Addy Osmani, `documentation-and-adrs` (MIT): https://github.com/addyosmani/agent-skills
