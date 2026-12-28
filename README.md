# Software factory

El código controla el flujo. Los agentes proponen y construyen dentro de sus límites. Una persona decide qué se construye y qué se integra.

## Uso

Necesitas Node 22.18 o superior, Git y [Claude Code](https://code.claude.com/docs) 2.1.316 o superior con la sesión iniciada. En la carpeta del proyecto debe existir un `factory.config.json` guardado en Git.

```bash
npm ci
npm run factory -- revisar          # una vez: comprueba que los agentes no salgan de su carpeta
npm run factory -- pedir "Quiero ..."
npm run factory -- decidir          # eliges, apruebas, corriges o integras
npm run factory -- seguir           # los agentes avanzan hasta tu siguiente decisión
npm run factory -- estado           # todo lo que falta y quién debe hacerlo
npm run factory -- mejorar          # mide a los agentes y propone cambios a sus instrucciones
npm run factory -- mejoras          # ves esos cambios con sus resultados y decides
```

## Qué recibe y qué entrega cada agente

| Agente | Recibe | Entrega | Lo usa |
| --- | --- | --- | --- |
| Planificador | Tu idea; después, la especificación y tus decisiones | Especificación con preguntas; después, tickets | Tú y los demás agentes |
| Investigador | Una pregunta, sin ver el código | Dos o tres opciones con fuentes de internet | Tú y el planificador |
| Arquitecto | Una pregunta, la especificación y el código | Opciones; tras tu elección, contratos y reglas en código | Tú, autor de pruebas y constructor |
| Autor de pruebas | El ticket y los contratos | Pruebas que fallan hasta que el cambio exista | El programa y QA |
| Constructor | El ticket, los contratos y las skills de su perfil | Código y nota de entrega, o un pedido de cambio de contrato | El programa y tú |
| Evaluador | Entregas de otros agentes, sin saber qué versión las produjo | Respuestas con cita, casos de prueba y cambios de instrucciones | El programa y tú |
| QA | El ticket, el código y los resultados de los controles | Un resultado con evidencia por criterio | El programa y tú |

La versión exacta está en `src/core/handoffs.ts`. El programa valida cada entrada y cada entrega, y un campo de más o de menos detiene el paso. Por eso QA no puede recibir la nota del constructor.

Si un ticket usa dos perfiles, los constructores trabajan al mismo tiempo en copias separadas. El programa une sus cambios y comprueba el resultado.

## Lo que falta y lo que aprende

`src/core/detector.ts` mira el proyecto y lista lo que falta: preguntas sin opciones, decisiones sin contratos, requisitos sin ticket, tickets detenidos y fallos sin una prueba que los evite. `seguir` atiende esa lista.

Cuando QA o una persona encuentra algo que los controles no vieron, el autor de pruebas propone una regla. El programa exige que detecte el fallo original, acepte su corrección y no moleste en otros trabajos. Tú decides si queda.

## Cómo mejoran los agentes

`mejorar` hace esto con el planificador; los demás se agregan cuando tengan casos propios en `evals/`:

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

## Configuración

`factory.config.json` se lee del último commit, así que un cambio debe estar guardado en Git para tener efecto.

- **`gates`**: controles propios del proyecto, en orden.
- **`profiles`**: qué carpetas edita cada constructor y qué skills carga. `factory:backend` usa la del motor; otra ruta se busca en el proyecto.
- **`contracts`**: archivos que solo cambia el arquitecto, con tu aprobación.
- **`risk`**: rutas de riesgo medio y alto. El riesgo decide qué apruebas y cuántas veces revisa QA.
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
- QA lee el código, también en modo ataque; todavía no abre la aplicación en un navegador.
- Un cambio de riesgo bajo pasa los controles, pero no lleva autor de pruebas ni QA.
- Si integras una rama con *squash*, la fábrica no la reconoce como integrada.
