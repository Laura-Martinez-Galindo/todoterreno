# Software factory

El código controla el flujo. Los agentes proponen y construyen dentro de sus límites. Una persona decide qué se construye y qué se integra.

## Uso

Necesitas Node 22.18 o superior, Git y [Claude Code](https://code.claude.com/docs) 2.1.316 o superior con la sesión iniciada. La configuración del proyecto va en `factory.config.json`, guardado en Git: la crea `preparar`. Para abrir pull requests necesitas también [GitHub CLI](https://cli.github.com) con la sesión iniciada.

```bash
npm ci
npm run factory -- preparar         # la primera vez en un proyecto: lee sus tecnologías y te hace seis preguntas
npm run factory -- revisar          # una vez: comprueba que los agentes no salgan de su carpeta
npm run factory -- pedir "Quiero ..."
npm run factory -- decidir          # eliges, apruebas, corriges o integras
npm run factory -- seguir           # los agentes avanzan hasta tu siguiente decisión
npm run factory -- estado           # todo lo que falta y quién debe hacerlo
npm run factory -- anotar "..."     # deja algo en la bandeja para planearlo después. No gasta
npm run factory -- salud            # dónde se traba la fábrica y qué conviene mejorar
npm run factory -- mejorar qa       # mide a un agente (planificador, tickets, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul) y propone cambios a sus instrucciones
npm run factory -- mejoras          # ves esos cambios con sus resultados y decides
```

## Qué recibe y qué entrega cada agente

| Agente | Recibe | Entrega | Lo usa |
| --- | --- | --- | --- |
| Planificador | Tu idea; después, la especificación y tus decisiones | Especificación con preguntas; después, tickets | Tú y los demás agentes |
| Investigador | Una pregunta, sin ver el código | Dos o tres opciones con fuentes de internet | Tú y el planificador |
| Arquitecto | Una pregunta, la especificación y el código | Opciones; tras tu elección, contratos y reglas en código | Tú, autor de pruebas y constructor |
| Autor de pruebas | El ticket y los contratos | Pruebas que fallan hasta que el cambio exista | El programa y QA |
| Constructor | El ticket, los contratos y las skills de las partes que toca | Código y nota de entrega, o un pedido de cambio de contrato | El programa y tú |
| Encargado de publicación | Los controles del proyecto, sus tecnologías y las decisiones de arquitectura | Archivos de GitHub Actions, claves que faltan y cómo volver atrás. Nunca publica ni ve claves | El programa y tú |
| Equipo rojo | El ticket, el cambio y sus partes delicadas | Huecos de seguridad con su archivo, su línea y la prueba que los confirmaría | El programa, el equipo azul y tú |
| Equipo azul | Los huecos que señaló el equipo rojo y el código | Una prueba que confirma cada uno, su causa y la defensa, o por qué era falso | El programa, el constructor y tú |
| Evaluador | Entregas de otros agentes, sin saber qué versión las produjo | Respuestas con cita, casos de prueba y cambios de instrucciones | El programa y tú |
| QA | El ticket, el código, los resultados de los controles y la aplicación abierta | Un resultado con evidencia y capturas por criterio | El programa y tú |

La versión exacta está en `src/core/handoffs.ts`. El programa valida cada entrada y cada entrega, y un campo de más o de menos detiene el paso. Por eso QA no puede recibir la nota del constructor.

Si un ticket pide una pantalla nueva, el constructor primero dibuja tres. El programa rechaza las que no caben en un celular, llaman a internet o son casi iguales. Las abres juntas en `.factory/pantallas/<ticket>/index.html` y escoges en `decidir`, con un ajuste si quieres. Nadie escribe pruebas ni código antes.

Si el constructor encuentra dos criterios que se contradicen, lo dice en `blocked` y el ticket vuelve al planificador.

La primera pantalla que escoges fija el estilo del proyecto: el constructor lo escribe en `DESIGN.md`, el programa revisa que los colores se lean y tú lo apruebas una vez. Desde ahí lo recibe quien haga una pantalla.

Un solo constructor hace todo el ticket, con las skills de servidor y de pantalla si toca ambos. En 18 corridas de dos casos pequeños, uno solo pasó todas las comprobaciones y gastó menos que dos separados.

## Cómo se adapta a cada proyecto

Los agentes son los mismos en todos lados. Lo que cambia está en el repositorio de cada proyecto:

- **`ficha.md`** (`charter`): negocio, tamaño, datos delicados, reglas y publicación. Cada agente recibe solo sus secciones. El investigador, que tiene internet, no recibe datos delicados ni reglas.
- **Tecnologías:** el programa lee las versiones instaladas. El constructor recibe además la documentación que traen las librerías en `node_modules`.
- **`DESIGN.md`** (`style`) y **reglas de arquitectura** (`contracts`): los aprueba la persona; las reglas las hace cumplir el programa.

## Qué entra en el contexto

Las especificaciones, decisiones y tickets se guardan en `factory/`, en el repositorio del proyecto. Ningún agente puede abrir esa carpeta: el programa le da solo lo de su paso. `salud` muestra qué parte del contexto de cada agente fueron instrucciones y papeles, y cuál lo que fue a leer.

## La bandeja

Si un agente ve algo que arreglar fuera de su paso, lo deja en `later`. El programa quita repetidos y te lo muestra en `decidir`, después de lo demás. Si aceptas, pasa al planificador como cualquier idea. Si no, guarda tu motivo y no lo vuelve a preguntar.

## Pull requests y publicación

Con `release` en la configuración:

1. Si GitHub no corre los mismos controles que este computador, el encargado de publicación escribe los archivos. El programa fija cada acción a su commit y rechaza los que den claves a código sin aprobar. Tú los revisas.
2. Cada ticket listo abre un pull request con su evidencia. No se une si GitHub no terminó o falló.
3. Al aprobarlo en `decidir`, el programa sube a la rama principal justo el commit que se probó.
4. `decidir` te ofrece publicar. El programa espera a que `production.url` abra y a que `production.version` muestre ese commit.
5. Si no queda bien, decides si vuelve a la versión anterior. Los datos que cambiaron no se recuperan.

Los controles y la aplicación no reciben las variables de este computador, salvo las básicas y las que nombre `env`. Solo el comando de publicar las recibe.

## Lo que falta y lo que aprende

`src/core/detector.ts` mira el proyecto y lista lo que falta: preguntas sin opciones, decisiones sin contratos, requisitos sin ticket, tickets detenidos y fallos sin una prueba que los evite. `seguir` atiende esa lista.

Cuando QA o una persona encuentra algo que los controles no vieron, el autor de pruebas propone una regla. El programa exige que detecte el fallo original, acepte su corrección y no moleste en otros trabajos. Tú decides si queda.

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

`src/core/plan-check.ts` devuelve la entrega si usa palabras que no se pueden medir, si no dice qué pasa cuando algo falla o si cita un archivo que no existe. Las skills de cada paso están en `src/core/skills.ts`; las de los demás agentes siguen en su versión anterior.

## Cómo investiga

1. El investigador tiene internet y no ve el código. Cada dato lleva la dirección, la fecha y la frase exacta de la página.
2. El programa abre cada página y busca esa frase. Si no está, se la devuelve una vez.
3. Cada opción debe traer algo en contra, y no todo puede salir del mismo sitio.
4. Tú ves los datos y cuáles no se pudieron comprobar, por ejemplo porque el sitio pide sesión.

## Cómo decide la arquitectura

1. El arquitecto compara dos o tres opciones con archivos del proyecto como fuente. Una debe usar lo que ya existe; si todas agregan piezas nuevas, el programa las devuelve.
2. Ves cada opción con lo nuevo que habría que mantener, qué falla primero y qué te haría cambiar de idea. Tú eliges.
3. El arquitecto vuelve esa decisión tipos y reglas. Por cada regla entrega un ejemplo que la rompe y otro que la cumple: el programa prueba ambos, y una regla que no detecta el suyo se devuelve.
4. Revisas las reglas y lo que ningún programa puede cuidar por ti.

Para que una regla sirva, uno de los `gates` del proyecto debe correrla: el linter, los tipos o una prueba.

## Cómo se prueba el mal uso

Cada ticket responde seis preguntas fijas: qué pasa con un dato ajeno, una acción repetida, un valor inválido, un corte a la mitad, una respuesta que muestra de más y un exceso de datos.

- Si algo aplica, tiene su criterio y su prueba, como cualquier otro. Si no aplica, el motivo lo lees antes de aprobar.
- Si el código construido abre una entrada al servidor y el plan dijo que nadie ajeno podía llegar, el programa te avisa.
- No depende del equipo rojo, que ataca después y busca lo que nadie previó.

Claude Code solo tiene permiso de escribir en las carpetas de cada paso. El programa lo comprueba otra vez al final, y `revisar` lo prueba en tu computador.

## Cómo se escriben las pruebas

1. El autor de pruebas lee el ticket y el código de hoy. No ve la implementación, y el constructor no ve las pruebas.
2. El programa corre la prueba de cada criterio antes de construir. Todas deben fallar, menos las que su autor declare en `already`. Si algo no cuadra, se las devuelve una vez con el motivo.
3. Cuando el cambio pasa, el programa repite las pruebas dos veces. Si alguna falla sin cambiar nada, el resultado es inestable y vuelve al constructor.
4. Luego rompe hasta seis líneas nuevas a propósito (`src/core/mutants.ts`). Las que ninguna prueba nota llegan a QA y a ti. En riesgo bajo no lo hace.

El programa también rechaza pruebas saltadas, con esperas fijas, con azar o que siempre dan verde (`src/core/inspect.ts`).

Para medirlo, cada caso de `evals/pruebas-*` trae soluciones correctas y equivocadas en `versiones`: unas buenas pruebas aceptan las primeras y rechazan las otras.

## Cómo se cuida la seguridad

- **Claves:** si una línea nueva trae una clave conocida, el cambio vuelve al constructor. El informe dice dónde, nunca el valor.
- **Partes delicadas:** una entrada nueva al servidor, permisos, sesiones, HTML sin limpiar o comandos llaman al equipo rojo, aunque el riesgo sea bajo.
- **Equipo rojo:** entra después de QA si el riesgo es alto o hay partes delicadas. Lee el código y señala qué protección falta y cómo comprobarlo.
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
5. Las capturas citadas quedan en `.factory/evidence/<ticket>`. En riesgo alto, otra sesión sin memoria de la primera intenta romper el cambio.

## Configuración

`factory.config.json` se lee del último commit, así que un cambio debe estar guardado en Git para tener efecto.

- **`gates`**: controles propios del proyecto, en orden.
- **`profiles`**: las partes del proyecto: qué carpetas permite cada una y qué skills carga el constructor. `factory:backend` usa la del motor; otra ruta se busca en el proyecto.
- **`contracts`**: archivos que solo cambia el arquitecto, con tu aprobación.
- **`risk`**: rutas de riesgo medio y alto. El riesgo decide qué apruebas y cuántas veces revisa QA.
- **`acceptance`**: `run` corre todas las pruebas de aceptación y `one` solo las que contienen `{name}`, por ejemplo `npx vitest run tests/acceptance -t "{name}"`. Sin `one`, el programa solo comprueba que falle el conjunto.
- **`acceptance.e2e`**: dónde van las pruebas de la aplicación completa, por ejemplo `["tests/acceptance/e2e/**"]`. Con este campo, cada criterio que se ve en pantalla debe tener la suya. `acceptance.run` debe correrlas también.
- **`app`**: cómo abrir la aplicación para que QA la use, por ejemplo `{ "start": "npm run dev", "url": "http://localhost:3000/" }`. Acepta `browser` (`chrome` o `msedge`), `waitSeconds` y `allowedHosts`. Sin este campo, QA solo lee el código y lo dice en su informe.
- **`limits`**: intentos, revisiones abiertas, tamaños y gasto por sesión.

Un patrón que empieza con `!` excluye archivos. Las aprobaciones, la configuración y `.github` están protegidas siempre.

## Carpetas

| Carpeta | Hace | No puede |
| --- | --- | --- |
| `src/core` | Decide: riesgo, permisos, formatos y faltantes | Usar disco, procesos o red |
| `src/workflow` | Ordena los pasos | Conocer Git o Claude |
| `src/adapters` | Habla con Git, Claude Code, internet y la terminal | Decidir el orden |
| `agents`, `skills` | Instrucciones cortas | Repetir reglas que ya aplica el código |

En cada proyecto, `factory/` guarda especificaciones, decisiones, tickets y aprobaciones.

## Límites actuales

- Los agentes no tienen terminal, pero los controles ejecutan en tu computador el código que ellos escriben. Úsala solo en proyectos tuyos y sin credenciales de producción.
- Un cambio aprobado pasó pocos casos, tres veces cada uno: reduce los errores conocidos, no garantiza los demás.
- Si integras una rama con *squash*, la fábrica no la reconoce como integrada.
