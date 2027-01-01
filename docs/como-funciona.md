# Cómo funciona

## Cómo se adapta a cada proyecto

Los agentes son los mismos en todos lados. Lo que cambia está en el repositorio de cada proyecto:

- **`ficha.md`** (`charter`): negocio, tamaño, datos delicados, reglas y publicación. Cada agente recibe solo sus secciones. El investigador, que tiene internet, no recibe datos delicados ni reglas.
- **Tecnologías:** el programa lee las versiones instaladas y le da a cada agente la guía de su caso: página, celular, escritorio o consola. El constructor recibe además la documentación que traen las librerías en `node_modules`. [Qué está comprobado en cada una](tecnologias.md).
- **Recursos** (`resources`): normas, manuales o cálculos del negocio, y lo que dice la documentación oficial de una tecnología poco común o que cambió hace poco. Cada agente ve una línea por recurso que diga cuándo abrirlo, y lo lee solo si su tarea lo pide. `equipar` propone los primeros: el investigador busca, el programa borra lo que no encuentra en la página citada y tú lees cada documento antes de que quede.
- **Servidores MCP** (`mcp`): vacío por defecto. QA ya trae su navegador, y la documentación de las librerías se lee de `node_modules`. Agrega uno solo si da algo que no está en el código, como los datos de un servicio externo. El investigador no puede tener ninguno: juntaría datos tuyos con internet.
- **`DESIGN.md`** (`style`) y **reglas de arquitectura** (`contracts`): los aprueba la persona; las reglas las hace cumplir el programa.

## Qué entra en el contexto

Las especificaciones, decisiones y tickets se guardan en `factory/`, en la carpeta del proyecto. Guárdala en Git cuando `decidir` te lo recuerde: así no se pierde y otra persona puede seguir. Ningún agente puede abrir esa carpeta: el programa le da solo lo de su paso, y de una decisión, solo lo que escogiste. `salud` muestra qué parte del contexto de cada agente fueron instrucciones y papeles, y cuál lo que fue a leer.

## La bandeja

Si un agente ve algo que arreglar fuera de su paso, lo deja en `later`. El programa quita repetidos y te lo muestra en `decidir`, después de lo demás. Si aceptas, pasa al planificador como cualquier idea. Si no, guarda tu motivo y no lo vuelve a preguntar.

## Pull requests y publicación

Con `release` en la configuración:

1. Si GitHub no corre los mismos controles que este computador, el encargado de publicación escribe los archivos. El programa fija cada acción a su commit y rechaza los que den claves a código sin aprobar. Tú los revisas.
2. Cada ticket listo abre un pull request con su evidencia. No se une si GitHub no terminó o falló.
3. Al aprobarlo en `decidir`, el programa sube a la rama principal justo el commit que se probó.
4. `decidir` te ofrece publicar. El programa espera a que `production.url` abra y a que `production.version` muestre ese commit.
5. Si no queda bien, decides si vuelve a la versión anterior. Los datos que cambiaron no se recuperan.

Los commits y los pull requests salen a nombre de quien trabaja en el proyecto: el autor que tiene Git ahí y la cuenta con la que entró en GitHub. Si Git no tiene nombre o dice Claude, el programa se detiene antes de gastar.

Los controles y la aplicación no reciben las variables de este computador, salvo las básicas y las que nombre `env`. Solo el comando de publicar las recibe.

## Aislar el código de los agentes

Los agentes no tienen terminal, pero los controles y la aplicación corren código que ellos escribieron. Sin aislar, ese código podría leer cualquier archivo tuyo.

Con `isolation`, cada comando corre en un contenedor de Docker nuevo que se borra al terminar:

- Solo ve la copia de trabajo de ese cambio. No ve tus documentos, tus claves ni el resto del disco.
- Los controles no tienen internet. Instalar librerías y abrir la aplicación sí lo tienen, porque lo necesitan.
- La aplicación solo se puede abrir desde este computador.
- Solo recibe las variables que nombre `env`.

`revisar` corre un programa que intenta leer un archivo tuyo, escribir afuera y salir a internet. Si logra algo de eso, la fábrica no trabaja en ese computador. Si Docker está cerrado, se detiene antes de gastar.

**Bases de datos y otros servicios.** Aislado, `localhost` ya no es tu computador. Si el proyecto necesita una base de datos, ponla en `services`: el programa la abre vacía para cada comando, en una red sin internet, y la borra al terminar. Por eso el comando debe crear sus propias tablas. Si un servicio no arranca, el trabajo se corta y no cuenta como fallo del cambio.

**Git.** La copia de trabajo no incluye el historial. Un control que use Git, como revisar solo los archivos cambiados, falla aislado: haz que revise todo.

La imagen debe traer la misma versión de Playwright que el proyecto. Al actualizar uno, cambia la otra. `mejorar` todavía no usa el contenedor: corre proyectos inventados de `evals/` con tus permisos.

### Sin Docker, en Windows (en prueba)

`factory aislar` prepara otra cuenta de Windows para correr ese código, con la [herramienta de Anthropic](https://github.com/anthropic-experimental/sandbox-runtime), que todavía es una versión temprana. Pide permiso de administrador una vez. Después, `"isolation": { "windows": true }` la enciende. Protege menos que Docker:

- No ve los archivos de tu usuario ni puede escribir fuera de su copia. Sí puede leer carpetas sueltas en `C:\` que no sean de un usuario.
- Un programa normal no sale a internet. Uno escrito para saltarse ese bloqueo podría lograrlo.
- Alcanza lo que tengas abierto en este computador, como una base de datos local.
- Node debe estar instalado para todos los usuarios. `services` no funciona.

`revisar` decide: si alcanza tus archivos o internet, la fábrica no trabaja así. Falta comprobarlo en una cuenta sin permisos de administrador.

## Un proyecto desde cero

En un repositorio vacío, `preparar` deja una configuración sin controles. Con ella puedes pedir, investigar, decidir y aprobar especificaciones, pero no construir.

1. La primera vez que pides algo, apruebas lo que el producto debe cumplir y [escoges la arquitectura](#cómo-se-aprueba-la-arquitectura-del-proyecto). Después el programa pregunta cuántos repositorios usar y con qué tecnologías.
2. Con lo que escojas, crea el proyecto con su instalador oficial y guárdalo en Git.
3. Corre `preparar` otra vez. Encuentra los controles y completa la configuración, sin preguntar de nuevo ni tocar tu ficha.

Las decisiones de arquitectura y tecnología valen para todo el proyecto: les llegan al planificador y al arquitecto en cada pedido nuevo.

## Manejarla desde el chat

`factory conectar` escribe dos cosas en `.claude/`: una skill que le enseña a Claude Code a manejar la fábrica, y unos hooks. Llevan rutas de tu computador, así que quedan fuera de Git.

1. Claude corre `preguntar`, que le entrega el texto que debes leer y la pregunta ya redactada.
2. Antes de mostrártela, un hook comprueba que sea exactamente la del programa. Si Claude la cambió o la contestó, no pasa.
3. Escoges o escribes tu respuesta. Otro hook la recibe de Claude Code y la guarda. Si lo que leíste cambió mientras tanto, no la guarda.

Lo que escribas en lugar de escoger nunca aprueba: llega como corrección.

Si Claude Code ve que falta algo en lo que vas a aprobar, lo deja con `sugerir` y sale como una opción más, hasta dos, con la marca «Sugerencia de Claude Code, no de la fábrica». Escogerla tampoco aprueba: los agentes la aplican y se te pregunta otra vez. Con dos sugerencias no cabe «Dejarlo para después»: cierra la pregunta y queda pendiente.

**Lo que el programa ya no asegura.** En la terminal, `decidir` exige una persona al teclado. En el chat, Claude Code tiene acceso a tu computador, y quien puede correr comandos podría falsificar una respuesta. Se le niegan los atajos conocidos: editar los papeles de la fábrica, llamar al hook o unir una rama `factory/`. Eso evita que lo haga por ayudar, no que lo logre si se lo propone. También puede resumirte mal un documento: el original queda en `.factory/decision.md`. Los agentes que construyen siguen sin terminal, y nada de esto cambia para ellos.

Si quieres la garantía completa en algo delicado, como publicar, déjalo para después en el chat y contéstalo con `factory decidir`.

## Lo que falta y lo que aprende

`src/core/detector.ts` mira el proyecto y lista lo que falta: preguntas sin opciones, decisiones sin contratos, requisitos sin ticket, tickets detenidos y fallos sin una prueba que los evite. `seguir` atiende esa lista.

Cuando QA o una persona encuentra algo que los controles no vieron, el autor de pruebas propone una regla. El programa exige que detecte el fallo original, acepte su corrección y no moleste en otros trabajos. Tú decides si queda.

Si la sesión se corta por el gasto o el tiempo, `seguir` continúa ese ticket donde iba: no repite las pruebas ni lo ya construido, y recuerda el último fallo.

Si se acaba el límite corto de tu plan, el programa espera la hora que da Claude Code y sigue solo, hasta tres veces y con el mismo tope de gasto. Se detiene igual en la primera decisión tuya. El computador debe quedar prendido. Con el límite semanal no espera: te dice cuándo vuelve.

El constructor no puede tocar los archivos que deciden los controles, como `tsconfig.json` o la configuración de las pruebas, salvo que tú apruebes un ticket que los nombre. En `package.json` puede agregar comandos, no cambiar los que ya existen.

Si un ticket se detiene dos veces por lo mismo, o cuatro veces en total, la fábrica deja de gastar y te pregunta en `decidir`. Lo que respondas le llega al planificador.

## Qué modelo usa cada agente

El modelo y el esfuerzo salen de una tabla por paso, en `src/core/models.ts`, y se ven en [los agentes](agentes.md). La idea es pagar por criterio solo donde un error cuesta más que el ahorro:

- **Planear, decidir la arquitectura, dibujar y buscar huecos de seguridad: Opus, esfuerzo medio.** Anthropic [lo recomienda](https://platform.claude.com/docs/en/build-with-claude/effort) como punto de partida. Un [estudio con equipos de agentes](https://arxiv.org/pdf/2606.20629) encontró que, al programar, un planificador fuerte con un ejecutor barato puede rendir más que usar el mismo modelo en ambos, y perder si se invierte. También dice que ningún reparto sirve para todo.
- **Construir, investigar y preparar la publicación: Sonnet, esfuerzo medio.** Su trabajo pasa por pruebas, controles o citas que el programa comprueba. Quien ejecuta suele ser lo más caro, porque relee todo en cada paso.
- **Escribir pruebas, QA, mirar pantallas y escribir el estilo: Opus, esfuerzo bajo.** Anthropic aconseja probar menos esfuerzo antes que cambiar de modelo.
- **Calificar con preguntas cerradas: Haiku, esfuerzo alto.** Cada respuesta lleva una cita. No se usa para investigar ni construir: en [mediciones independientes](https://artificialanalysis.ai/models/comparisons/claude-haiku-5-5-vs-claude-sonnet-5-6) queda muy por debajo de Sonnet en conocimiento y en código.

El reparto exacto es criterio nuestro: todavía no se ha medido con los casos de `evals/`. `factory salud` muestra a quién se le devuelve más trabajo.

## Cómo se escoge el diseño

Un ticket con una pantalla nueva se detiene antes de construir. Así sale lo que ves:

1. Si el proyecto todavía no tiene `DESIGN.md`, el investigador busca cómo son las pantallas que ya usa la gente de ese oficio. El programa comprueba cada frase citada y toma fotos de tres o cuatro referencias, al menos una que no es software. Se hace una sola vez.
2. El diseñador dibuja tres pantallas. Sin estilo aprobado, cada una propone el suyo: fondo, colores, letra, densidad y un rasgo propio. Con estilo aprobado, las tres lo respetan y cambia la distribución.
3. El programa las abre en un navegador y mide lo que se ve: que quepan, que no se repitan, que se lean sobre su fondo, cuántas cajas, tamaños y etiquetas en mayúsculas tienen, y si usan la letra del computador.
4. Otra sesión, que no sabe quién las dibujó ni por qué, mira las imágenes y dice qué está mal. El diseñador corrige una vez. Después las ves tú.
5. De la que escoges sale `DESIGN.md`. Lo apruebas y desde ahí manda. Las letras quedan en `fuentes/`, al lado, con su licencia libre.

Si la pantalla es para mirar datos, vender, hacer un trámite, usar en el celular, conversar con una IA o leer, el diseñador recibe además una guía corta de ese tipo. Una herramienta de trabajo y una página para atraer clientes ya están en la guía general.

**Si no tienes logo**, el nombre va escrito con la letra del estilo, sin inventar un dibujo. Si pides uno, son tres ideas distintas, primero en negro. **Si nombras un producto que te gusta**, el investigador mira el suyo y el diseñador toma una decisión de ahí, no el estilo entero.

Mientras escoges el estilo solo se dibuja una pantalla; las demás esperan.

**Si tienes una captura de algo que te gusta**, `factory estilo "qué te gusta de ahí" --archivo captura.png`. El programa mide sus colores y cuánto ocupa cada uno. Una de las tres propuestas toma de ahí colores, letra y espacios; las otras dos, solo el carácter. Ninguna copia logos, textos ni imágenes. La captura queda en `.factory`, que no va a Git.

**Si el estilo no te gusta**, `factory estilo "qué no te gusta"`, o díselo a Claude Code. La siguiente pantalla sin construir propone tres estilos nuevos y el que escojas reemplaza al anterior. Tus aprobaciones se conservan. Si ya todo está construido, queda como un trabajo nuevo.

**Después de construir**, el programa mide igual la primera pantalla real. Lo que no se lee o se corta lo revisa QA; lo que solo parece plantilla te lo avisa al aprobar el cambio, sin bloquearlo.

El programa reconoce costumbres, no el buen gusto: que algo te guste lo decides tú.

## Cómo mejoran los agentes

`mejorar <agente>` hace esto con el planificador, el investigador, el arquitecto, QA, el autor de pruebas, el constructor y los equipos rojo y azul; los demás se agregan cuando tengan casos propios en `evals/`:

1. Si corregiste una especificación, el evaluador inventa un caso con el mismo error y datos falsos. El caso queda solo si el agente vuelve a fallar.
2. El evaluador responde entregas cuya respuesta ya se conoce. Si se equivoca, no se mide nada.
3. Cada caso corre tres veces. Lo que se puede comprobar con un patrón lo comprueba el programa; lo demás lo responde el evaluador, con una cita que el programa busca en la entrega.
4. Si algo falla, el evaluador propone hasta dos ediciones pequeñas. El programa las prueba en memoria con los mismos casos y con los reservados, que el evaluador no vio.
5. Solo queda la propuesta que mejora algo sin empeorar nada. No se aplica hasta que la aceptas en `mejoras`.

Medir una vez cuesta alrededor de 3 a 5 USD de uso, así que no corre solo: `estado` te avisa cuando hay correcciones pendientes.

## Cómo planifica

1. El planificador lee el código y entrega una especificación con lo que ya existe, lo que supuso y hasta cinco preguntas. Cada pregunta dice qué cambia según la respuesta.
2. Tú respondes. El planificador reescribe la especificación con tus respuestas y puede abrir otra ronda, hasta tres.
3. Apruebas el resultado y lo divide en tickets.

`src/core/plan-check.ts` devuelve la entrega si usa palabras que no se pueden medir, si no dice qué pasa cuando algo falla o si cita un archivo que no existe.

### Un error va por un camino corto

`arreglar "<lo que falla>"` no hace especificación. El planificador busca la causa en el código, cita los archivos donde se ve y deja un ticket, que es lo único que apruebas antes de construir. De ahí en adelante nada cambia: la prueba que repite el error debe fallar antes del arreglo, y el arreglo pasa por los mismos controles, QA, equipo rojo y tu revisión. Si resulta que no es un error sino algo que quieres distinto, o que hay que decidir algo, pasa solo al camino completo.

### Lo que respondes una vez

Cuando una respuesta tuya sobre el negocio serviría para otros pedidos, el programa te pregunta si vale para todo el proyecto. Si dices que sí, el planificador la recibe en cada pedido nuevo y no la vuelve a preguntar. Puedes escribir la regla con tus palabras.

### Lo que corriges una vez

Cuando dices «siempre» o «nunca», corriges algo por segunda vez o rechazas un estilo, el programa te pregunta si eso vale en todos tus proyectos, solo en este o solo esa vez. Nada se guarda sin tu respuesta, y se guarda con tus palabras.

Cada agente recibe solo lo que le toca: lo de las pantallas va al diseñador, y al constructor cuando hace una; lo del producto, al planificador; lo del código, a quien diseña, prueba y construye. El investigador, que sale a internet, no recibe ninguno. Lo que pides en el momento manda sobre lo guardado.

Hay espacio para 20, para que no le quiten lugar al código. `recordar` los muestra y `olvidar <id>` quita uno. Los del proyecto quedan en `factory/gustos`; los de todos, en la carpeta `.todoterreno` de tu usuario, fuera de cualquier repositorio.

## Cómo investiga

1. El investigador tiene internet y no ve el código. Cada dato lleva la dirección, la fecha y la frase exacta de la página.
2. El programa abre cada página y busca esa frase. Si no está, se la devuelve una vez.
3. Cada opción debe traer algo en contra, y no todo puede salir del mismo sitio.
4. Tú ves los datos y cuáles no se pudieron comprobar, por ejemplo porque el sitio pide sesión.

## Cómo se aprueba la arquitectura del proyecto

Antes de construir lo primero, tú apruebas dos cosas. Son las más caras de cambiar después.

1. **Lo que el producto debe cumplir.** El arquitecto responde por las nueve características de la norma ISO/IEC 25010:2023: función, rendimiento, compatibilidad, uso, confiabilidad, seguridad, mantenimiento, flexibilidad y protección de las personas. Cada una lleva una situación y un número que se pueda comprobar, o el motivo por el que no cambia nada. El programa no acepta que falte una, ni que todas sean lo más importante. Ves cuáles números propuso él y los corriges.
2. **La arquitectura.** El investigador trae casos reales, normas y estudios científicos. El programa abre cada página, descarta lo que no encuentra y pide otra vuelta si no hay ningún estudio. El arquitecto compara dos o tres formas del sistema contra cada atributo que aprobaste. Ves una tabla con lo que cumple y lo que sacrifica cada una, sus partes, sus fuentes y cuántos estudios hubo, aunque sean cero. Tú escoges.

Después:

- Queda escrita en `factory/arquitectura.md`, con la comparación completa.
- Los repositorios y las tecnologías se preguntan después, para esa arquitectura.
- Lo que aprobaste llega a quien planea, prueba, construye y revisa. Un ticket que toca un atributo lleva un criterio con esa medida.
- Si contradice tickets que ya estaban planeados, esos vuelven al planificador y los apruebas otra vez. Los demás conservan tu aprobación.
- Mientras tanto se pueden escoger pantallas y estilo, pero no se construye.

Si el proyecto es muy pequeño, respondes que no hace falta. En uno que ya tiene código, `arquitectura "<motivo>"` la revisa cuando quieras. Son tres sesiones de agentes más, una sola vez por proyecto.

## Cómo decide una parte de la arquitectura

1. El investigador busca primero casos parecidos, límites oficiales y normas. El programa abre cada página y descarta lo que no encuentre. Es una sesión más por cada decisión de arquitectura.
2. El arquitecto compara dos o tres opciones con esos datos y los archivos del proyecto. No navega: quien lee páginas ajenas no lee tu código. Una debe usar lo que ya existe; si todas agregan piezas nuevas, el programa las devuelve.
3. Ves cada opción con sus enlaces a favor y en contra, o un aviso si no tiene, lo nuevo que habría que mantener, qué falla primero y qué te haría cambiar de idea. Tú eliges.
4. El arquitecto vuelve esa decisión tipos y reglas. Por cada regla entrega un ejemplo que la rompe y otro que la cumple: el programa prueba ambos, y una regla que no detecta el suyo se devuelve.
5. Revisas las reglas y lo que ningún programa puede cuidar por ti.

Para que una regla sirva, uno de los `gates` del proyecto debe correrla: el linter, los tipos o una prueba.

## Cómo se prueba el mal uso

Cada ticket responde seis preguntas fijas: qué pasa con un dato ajeno, una acción repetida, un valor inválido, un corte a la mitad, una respuesta que muestra de más y un exceso de datos.

- Si algo aplica, tiene su criterio y su prueba, como cualquier otro. Si no aplica, el motivo lo lees antes de aprobar.
- Si el código construido abre una entrada al servidor y el plan dijo que nadie ajeno podía llegar, el programa te avisa.
- No depende del equipo rojo, que ataca después y busca lo que nadie previó.

Claude Code solo tiene permiso de escribir en las carpetas de cada paso. El programa lo comprueba otra vez al final, y `revisar` lo prueba en tu computador.

## Cómo construye

Cuando el constructor cree que terminó, el programa corre los controles que él puede ver (`src/hooks/self-check.ts`). Si uno falla, lo corrige ahí mismo, con el código que ya leyó. Las pruebas de aceptación del ticket no se le muestran: las corre el programa después.

## Cómo se escriben las pruebas

1. El autor de pruebas lee el ticket y el código de hoy. No ve la implementación, y el constructor no ve las pruebas.
2. El programa comprueba que tu comando de pruebas corra cada archivo nuevo, y que ninguna falle por una herramienta que el proyecto no tiene. Después corre la prueba de cada criterio antes de construir. Todas deben fallar, menos las que su autor declare en `already`. Si algo no cuadra, se las devuelve una vez con el motivo.
3. Cuando el cambio pasa, el programa repite las pruebas dos veces. Si alguna falla sin cambiar nada, el resultado es inestable y vuelve al constructor.
4. Luego rompe hasta seis líneas nuevas a propósito (`src/core/mutants.ts`). Las que ninguna prueba nota llegan a QA y a ti. En riesgo bajo no lo hace.

El programa también rechaza pruebas saltadas, con esperas fijas, con azar o que siempre dan verde (`src/core/inspect.ts`).

Para medirlo, cada caso de `evals/pruebas-*` trae soluciones correctas y equivocadas en `versiones`: unas buenas pruebas aceptan las primeras y rechazan las otras.

## Cómo se cuida la seguridad

- **Claves:** si una línea nueva trae una clave conocida, el cambio vuelve al constructor. El informe dice dónde, nunca el valor.
- **Partes delicadas:** una entrada nueva al servidor, permisos, sesiones, HTML sin limpiar o comandos llaman al equipo rojo, aunque el riesgo sea bajo.
- **Equipo rojo:** entra después de QA si el riesgo es alto, si el ticket habla de dinero, permisos o datos personales, o si el programa ve una parte delicada en el código. Lee el código y señala qué protección falta y cómo comprobarlo.
- **Equipo azul:** comprueba cada sospecha con una prueba que la repite y otra del uso normal. El programa exige que hoy la primera falle y la segunda pase. Si no se confirma, no detiene el cambio.
- **`liveAttack`:** además, el equipo rojo ataca la copia local abierta. Está apagado porque el filtro de seguridad de Claude suele frenarlo. Si lo frena, te avisa.
- El constructor corrige, el programa corre esas pruebas y el equipo rojo vuelve a revisar. Las pruebas quedan en el proyecto.
- **Avisos para ti:** dependencias nuevas y pruebas quitadas.

Es una red mínima. Si el proyecto lo permite, suma a `gates` la revisión de dependencias (`npm audit --audit-level=high`), gitleaks y semgrep. Ninguno de ellos detecta bien quién puede hacer qué: para eso está el equipo rojo.

## Cómo revisa QA

1. El programa abre la aplicación del cambio y prepara un navegador vacío, sin tus sesiones. Si no abre, el motivo vuelve al constructor.
2. QA usa la aplicación criterio por criterio. Solo puede hacer lo que haría una persona: no ejecuta código en la página ni sube archivos.
3. El navegador solo llega a la aplicación y a los sitios de `allowedHosts`. Lo demás lo bloquea `src/adapters/proxy.ts`.
4. `src/workflow/review.ts` devuelve el informe si falta un criterio, si no usó la aplicación o si cita una captura que no existe.
5. Las capturas citadas quedan en `.factory/evidence/<ticket>`.
6. Si QA aprueba, el programa toca la aplicación al azar: clics, campos con textos raros, atrás. Busca lo que nadie tiene que interpretar, como que la página falle o el servidor responda 500. Solo devuelve el trabajo por algo que se repite y que no pasaba antes del cambio, y una sola vez. Lo demás te lo avisa. No gasta tu plan.
7. Cuando se une el último ticket de una idea de dos o más, QA la recorre completa y responde por cada requisito y por lo que debía lograr. Lo que no cumpla te llega en `decidir`.

## Carpetas

| Carpeta | Hace | No puede |
| --- | --- | --- |
| `src/core` | Decide: riesgo, permisos, formatos y faltantes | Usar disco, procesos o red |
| `src/workflow` | Ordena los pasos | Conocer Git o Claude |
| `src/adapters` | Habla con Git, Claude Code, internet y la terminal | Decidir el orden |
| `agents`, `skills` | Instrucciones cortas | Repetir reglas que ya aplica el código |

En cada proyecto, `factory/` guarda especificaciones, decisiones, tickets y aprobaciones.
