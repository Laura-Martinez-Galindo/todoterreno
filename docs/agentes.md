# Los agentes

Esta página la genera `npm run docs` a partir del código. Todos leen también [_comun.md](../agents/_comun.md). Ninguno tiene terminal.

Las skills las escoge el programa: el agente recibe las de su paso y no carga las demás. Cada skill nombra sus fuentes al final, y esa parte no llega al agente.

## Planificador

Convierte tu idea en una especificación con preguntas y después la divide en tickets.

**Nunca puede:** decidir por ti, ni entregar criterios que no se puedan comprobar.

### spec: especificación
- **Recibe:** `request`, `charter`, `previous`, `decisions`, `otherSpecs`, `repeatedFailures`, `standing`, `asked`
- **Lo usa:** tú, arquitecto, planificador
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `descubrimiento`, `requisitos`
- **Instrucciones:** [planner.md](../agents/planner.md), [planner.spec.md](../agents/planner.spec.md)

### tickets: tickets
- **Recibe:** `spec`, `decisions`, `requirements`, `profiles`, `repeatedFailures`
- **Lo usa:** tú, autor de pruebas, constructor, QA
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `dividir-trabajo`, `requisitos`
- **Instrucciones:** [planner.md](../agents/planner.md), [planner.tickets.md](../agents/planner.tickets.md)

### replan: ticket corregido
- **Recibe:** `ticket`, `spec`, `decisions`, `reason`, `failures`
- **Lo usa:** tú, autor de pruebas, constructor, QA
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `dividir-trabajo`, `requisitos`
- **Instrucciones:** [planner.md](../agents/planner.md), [planner.replan.md](../agents/planner.replan.md)

### diagnose: causa de un error y su arreglo
- **Recibe:** `request`, `charter`, `standing`, `profiles`
- **Lo usa:** tú, autor de pruebas, constructor, QA
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `requisitos`
- **Instrucciones:** [planner.md](../agents/planner.md), [planner.diagnose.md](../agents/planner.diagnose.md)

## Investigador

Busca en internet datos del negocio y compara opciones. El programa abre cada página y confirma la frase citada.

**Nunca puede:** ver el código ni los datos delicados del proyecto.

### research: opciones comparadas
- **Recibe:** `question`, `charter`, `stack`, `sites`, `decided`
- **Lo usa:** tú, planificador
- **Puede:** buscar y abrir páginas en internet
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `investigar`
- **Instrucciones:** [researcher.md](../agents/researcher.md), [researcher.research.md](../agents/researcher.research.md)

### evidence: datos para una decisión de arquitectura
- **Recibe:** `question`, `charter`, `stack`, `sites`, `decided`, `qualities`
- **Lo usa:** arquitecto, tú
- **Puede:** buscar y abrir páginas en internet
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `investigar`, `fuentes-cientificas` si es la arquitectura de todo el proyecto
- **Instrucciones:** [researcher.md](../agents/researcher.md), [researcher.evidence.md](../agents/researcher.evidence.md)

### references: referencias para el diseño
- **Recibe:** `screen`, `charter`
- **Lo usa:** diseñador, tú
- **Puede:** buscar y abrir páginas en internet
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `investigar`
- **Instrucciones:** [researcher.md](../agents/researcher.md), [researcher.references.md](../agents/researcher.references.md)

### equip: conocimiento del negocio y de la tecnología
- **Recibe:** `charter`, `stack`, `sites`, `decided`, `known`
- **Lo usa:** tú, el programa
- **Puede:** buscar y abrir páginas en internet
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `investigar`
- **Instrucciones:** [researcher.md](../agents/researcher.md), [researcher.equip.md](../agents/researcher.equip.md)

## Arquitecto

Compara formas de construir algo y vuelve la que escoges tipos y reglas que se comprueban solas.

**Nunca puede:** cambiar un contrato sin tu aprobación.

### qualities: atributos de calidad
- **Recibe:** `charter`, `stack`, `works`, `standing`, `previous`, `correction`
- **Lo usa:** tú, investigador, arquitecto
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** ninguna
- **Instrucciones:** [architect.md](../agents/architect.md), [architect.qualities.md](../agents/architect.qualities.md)

### design: opciones de arquitectura
- **Recibe:** `question`, `spec`, `charter`, `stack`, `decisions`, `qualities`, `works`, `evidence`
- **Lo usa:** tú, planificador
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `decidir-arquitectura`, `arquitectura-completa` si es la de todo el proyecto, o `que-libreria` si usa React
- **Instrucciones:** [architect.md](../agents/architect.md), [architect.design.md](../agents/architect.design.md)

### contracts: contratos y reglas
- **Recibe:** `decision`, `spec`, `failure`, `folders`
- **Lo usa:** autor de pruebas, constructor, tú
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo medio
- **Skills:** `reglas-de-arquitectura`
- **Instrucciones:** [architect.md](../agents/architect.md), [architect.contracts.md](../agents/architect.contracts.md)

## Autor de pruebas

Escribe la prueba de cada criterio antes de que exista el código, y la regla que evita un error ya visto.

**Nunca puede:** ver la implementación.

### tests: pruebas de aceptación
- **Recibe:** `ticket`, `decisions`, `folders`, `e2e`, `names`, `platform`, `command`
- **Lo usa:** el programa, QA
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo bajo
- **Skills:** `diseno-de-pruebas`, `pruebas-de-pantalla` o `pruebas-de-celular` si hay pantalla y `casos-de-abuso` si aplica un mal uso
- **Instrucciones:** [testAuthor.md](../agents/testAuthor.md), [testAuthor.tests.md](../agents/testAuthor.tests.md)

### lesson: prueba o regla aprendida
- **Recibe:** `id`, `failure`, `solution`, `rejected`, `folders`
- **Lo usa:** el programa, tú
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo bajo
- **Skills:** `reglas-aprendidas`, `diseno-de-pruebas`
- **Instrucciones:** [testAuthor.md](../agents/testAuthor.md), [testAuthor.lesson.md](../agents/testAuthor.lesson.md)

## Diseñador

Dibuja tres pantallas para que escojas, las revisa ya abiertas y escribe el estilo del proyecto.

**Nunca puede:** tocar el código de la aplicación, ni cambiar un estilo que ya aprobaste sin que lo pidas.

### style: estilo del proyecto
- **Recibe:** `charter`, `screen`, `correction`, `folders`
- **Lo usa:** tú, diseñador, constructor
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo bajo
- **Skills:** ninguna
- **Instrucciones:** [designer.md](../agents/designer.md), [designer.style.md](../agents/designer.style.md)

### screens: tres pantallas para escoger
- **Recibe:** `ticket`, `decisions`, `charter`, `correction`, `folders`, `style`, `fonts`, `references`, `looks`, `rejected`
- **Lo usa:** tú, diseñador, constructor, QA
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo medio
- **Skills:** `proponer-pantallas`, `direccion-visual` si todavía no hay un estilo o pediste otro, y una guía si la pantalla es de datos, tienda, trámite, celular, asistente de IA o lectura (`tipo-…`)
- **Instrucciones:** [designer.md](../agents/designer.md), [designer.screens.md](../agents/designer.screens.md)

### critique: revisión de las pantallas abiertas
- **Recibe:** `need`, `charter`, `style`, `correction`, `pictures`
- **Lo usa:** diseñador
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo bajo
- **Skills:** `mirar-pantallas`
- **Instrucciones:** [designer.md](../agents/designer.md), [designer.critique.md](../agents/designer.critique.md)

## Constructor

Construye el ticket, servidor y pantalla.

**Nunca puede:** ver las pruebas de aceptación de su ticket, ni tocar contratos, reglas o carpetas ajenas.

### build: código y nota de entrega
- **Recibe:** `ticket`, `decisions`, `profile`, `skills`, `failure`, `folders`, `screen`, `style`, `docs`
- **Lo usa:** el programa, tú
- **Puede:** leer el código y escribir en las carpetas de su paso; los controles del proyecto, que el programa corre antes de aceptar su entrega (hook `Stop`)
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `construir`, `backend` y `frontend`, según lo que toque el ticket
- **Instrucciones:** [builder.md](../agents/builder.md)

## QA

Usa la aplicación en un navegador vacío y reúne evidencia de cada criterio.

**Nunca puede:** leer la nota del constructor, ni salir de la aplicación.

### verify: informe con evidencia
- **Recibe:** `ticket`, `decisions`, `changes`, `results`, `screen`, `app`
- **Lo usa:** el programa, tú
- **Puede:** leer y buscar en el código; un navegador aparte (Playwright MCP) que solo llega a la aplicación
- **Modelo:** opus, esfuerzo bajo
- **Skills:** `revision-con-evidencia`, `explorar-app`, `explorar-celular` o `explorar-consola`, según lo que se pueda abrir
- **Instrucciones:** [qa.md](../agents/qa.md)

### whole: informe de la idea completa
- **Recibe:** `spec`, `tickets`, `decisions`, `app`
- **Lo usa:** el programa, tú
- **Puede:** leer y buscar en el código; el mismo navegador aparte
- **Modelo:** opus, esfuerzo bajo
- **Skills:** `revision-con-evidencia`, `explorar-app`, `explorar-celular` o `explorar-consola`, según lo que se pueda abrir
- **Instrucciones:** [qa.md](../agents/qa.md), [qa.whole.md](../agents/qa.whole.md)

## Equipo rojo

Lee el cambio como lo haría un atacante y señala qué protección falta.

**Nunca puede:** tocar algo fuera de la copia de prueba.

### audit: revisión de seguridad del código
- **Recibe:** `ticket`, `decisions`, `charter`, `changes`, `sensitive`, `previous`
- **Lo usa:** el programa, equipo azul, tú
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** `revisar-seguridad`
- **Instrucciones:** [red.md](../agents/red.md), [red.audit.md](../agents/red.audit.md)

### attack: ataques intentados
- **Recibe:** `ticket`, `decisions`, `changes`, `sensitive`, `previous`, `app`
- **Lo usa:** el programa, equipo azul, tú
- **Puede:** leer y buscar en el código; un navegador aparte y peticiones directas, solo a la aplicación. Apagado por defecto
- **Modelo:** opus, esfuerzo medio
- **Skills:** `ataque`, `explorar-app`, `explorar-celular` o `explorar-consola`, según lo que se pueda abrir
- **Instrucciones:** [red.md](../agents/red.md), [red.attack.md](../agents/red.attack.md)

## Equipo azul

Comprueba cada sospecha del equipo rojo con una prueba y propone la defensa.

**Nunca puede:** dar por cierto un hueco que ninguna prueba confirma.

### defend: defensa y prueba del ataque
- **Recibe:** `ticket`, `breaches`, `folders`, `names`, `suspected`
- **Lo usa:** el programa, constructor, tú
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** opus, esfuerzo medio
- **Skills:** `defensa`, `diseno-de-pruebas`
- **Instrucciones:** [blue.md](../agents/blue.md)

## Encargado de publicación

Escribe los archivos de GitHub Actions para tus tecnologías y dice cómo se publica y se vuelve atrás.

**Nunca puede:** publicar ni ver una clave. Los pull requests y la publicación los hace el programa.

### pipeline: controles en GitHub y publicación
- **Recibe:** `charter`, `stack`, `decisions`, `commands`, `release`, `correction`, `folders`
- **Lo usa:** el programa, tú
- **Puede:** leer el código y escribir en las carpetas de su paso
- **Modelo:** sonnet, esfuerzo medio
- **Skills:** `publicar`
- **Instrucciones:** [releaser.md](../agents/releaser.md)

## Evaluador

Mide a los demás agentes con casos conocidos y propone cambios a sus instrucciones.

**Nunca puede:** aplicar un cambio: lo decides tú.

### judge: respuestas con cita
- **Recibe:** `delivery`, `questions`
- **Lo usa:** el programa
- **Puede:** leer y buscar en el código
- **Modelo:** haiku, esfuerzo alto
- **Skills:** ninguna
- **Instrucciones:** [evaluator.md](../agents/evaluator.md), [evaluator.judge.md](../agents/evaluator.judge.md)

### case: caso de prueba inventado
- **Recibe:** `correction`, `delivery`, `rejected`
- **Lo usa:** el programa, tú
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo bajo
- **Skills:** ninguna
- **Instrucciones:** [evaluator.md](../agents/evaluator.md), [evaluator.case.md](../agents/evaluator.case.md)

### improve: cambio de instrucciones
- **Recibe:** `files`, `failures`, `rejected`
- **Lo usa:** el programa, tú
- **Puede:** leer y buscar en el código
- **Modelo:** opus, esfuerzo medio
- **Skills:** ninguna
- **Instrucciones:** [evaluator.md](../agents/evaluator.md), [evaluator.improve.md](../agents/evaluator.improve.md)
