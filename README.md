# Todoterreno

Una fábrica de software con [Claude Code](https://code.claude.com/docs). Le cuentas una idea y diez agentes especializados la planean, la construyen, la prueban y la revisan. Tú decides en cada paso importante.

- **El programa controla el flujo.** Qué sigue, quién puede tocar qué y qué es un resultado válido está en código, no en un texto que un agente pueda olvidar.
- **Nadie se revisa a sí mismo.** Quien escribe las pruebas no ve la implementación, y quien construye no ve esas pruebas.
- **El contexto es para tu código.** Cada agente recibe solo lo de su paso, y ninguno puede abrir los papeles de la fábrica.
- **Sirve para cualquier proyecto.** Lo propio de cada uno vive en su repositorio, no aquí.

```mermaid
flowchart LR
  idea([Tu idea]) --> plan[Planificador] --> preguntas[Investigador y arquitecto] --> tu1{{Tú escoges y apruebas}}
  tu1 --> pruebas[Autor de pruebas] --> construir[Constructor] --> controles[Controles del programa] --> qa[QA]
  qa --> seguridad[Equipos rojo y azul, si hay partes delicadas] --> tu2{{Tú revisas}} --> publicar[Pull request y publicación]
  controles -- falla --> construir
  qa -- falla --> construir
  seguridad -- falla --> construir
```

## Instalar

Necesitas Node 22.18 o superior, Git, Chrome o Edge y Claude Code 2.1.316 o superior con la sesión iniciada. Para abrir pull requests, también [GitHub CLI](https://cli.github.com) con la sesión iniciada.

```bash
git clone https://github.com/Laura-Martinez-Galindo/todoterreno.git
cd todoterreno
npm ci
npm link        # deja el comando «factory» disponible en cualquier carpeta
```

Para actualizarla: `git pull` y `npm ci`.

## Usarla en un proyecto

En la carpeta del proyecto, que debe tener Git y `package.json`:

```bash
factory preparar     # lee tus tecnologías y te hace seis preguntas
                     # lee lo que creó, corrige lo que falte y guárdalo en Git
factory revisar      # comprueba en tu computador que los agentes no salgan de su carpeta
factory equipar      # busca lo que hay que saber de tu negocio; tú decides qué queda
factory pedir "Quiero ..."
factory decidir      # escoges, apruebas, corriges o integras
factory seguir       # los agentes avanzan hasta tu siguiente decisión
```

`decidir` y `seguir` se repiten hasta terminar. Además:

| Comando | Para qué |
| --- | --- |
| `factory estado` | Todo lo que falta y quién debe hacerlo |
| `factory anotar "..."` | Dejar algo para planearlo después. No gasta |
| `factory salud` | Dónde se traba la fábrica, cuánto cuesta y cuánto contexto no es código |
| `factory mejorar qa` | Medir a un agente y proponer cambios a sus instrucciones |
| `factory mejoras` | Ver esas propuestas con sus resultados y decidir |

## Qué necesita cada proyecto

`preparar` crea lo básico. Entre más completes, menos adivinan los agentes:

| Qué | Dónde | Quién lo usa |
| --- | --- | --- |
| Controles: tipos, linter y pruebas | `gates` | El programa. Sin ellos nadie sabe si un cambio sirve |
| Negocio, tamaño, datos delicados y reglas | `ficha.md` | Cada agente lee solo su parte |
| Cómo abrir la aplicación | `app` | QA |
| Rutas donde un error cuesta caro | `risk` | El programa, para pedir más revisión |
| Normas, cálculos y documentos del negocio | `resources` | Los agentes que nombres. Reciben la lista y abren solo lo que necesitan |
| Servicios externos por MCP | `mcp` | Los agentes que nombres, solo con las herramientas que permitas |
| Colores, letras y espacios | `DESIGN.md` | Quien hace pantallas. Sale de la primera que escojas |
| GitHub y publicación | `release` | El programa |

Todos los campos están en [configuración](docs/configuracion.md). Si tu proyecto no es de Node, copia el `factory.config.json` de la fábrica y cambia los comandos: `preparar` todavía no lo hace por ti.

## Los agentes

| Agente | Recibe | Entrega |
| --- | --- | --- |
| Planificador | Tu idea; después, la especificación y tus decisiones | Especificación con preguntas; después, tickets |
| Investigador | Una pregunta, sin ver el código | Dos o tres opciones con fuentes de internet |
| Arquitecto | Una pregunta, la especificación y el código | Opciones; tras tu elección, contratos y reglas en código |
| Autor de pruebas | El ticket y los contratos | Pruebas que fallan hasta que el cambio exista |
| Constructor | El ticket, los contratos y las skills de las partes que toca | Código y nota de entrega, o un pedido de cambio de contrato |
| Encargado de publicación | Los controles del proyecto, sus tecnologías y las decisiones de arquitectura | Archivos de GitHub Actions, claves que faltan y cómo volver atrás. Nunca publica ni ve claves |
| Equipo rojo | El ticket, el cambio y sus partes delicadas | Huecos de seguridad con su archivo, su línea y la prueba que los confirmaría |
| Equipo azul | Los huecos que señaló el equipo rojo y el código | Una prueba que confirma cada uno, su causa y la defensa, o por qué era falso |
| Evaluador | Entregas de otros agentes, sin saber qué versión las produjo | Respuestas con cita, casos de prueba y cambios de instrucciones |
| QA | El ticket, el código, los resultados de los controles y la aplicación abierta | Un resultado con evidencia y capturas por criterio |

Sus instrucciones, herramientas, permisos y skills, paso por paso: [los agentes](docs/agentes.md). Cómo encaja todo: [cómo funciona](docs/como-funciona.md).

## Límites actuales

- Los agentes no tienen terminal, pero los controles ejecutan en tu computador el código que ellos escriben. Úsala solo en proyectos tuyos y sin credenciales de producción.
- Un cambio aprobado pasó pocos casos, tres veces cada uno: reduce los errores conocidos, no garantiza los demás.
- Si integras una rama con *squash*, la fábrica no la reconoce como integrada.
- El equipo rojo entra cuando el riesgo es alto o el programa reconoce una parte delicada. Reconocerla depende de patrones: marca en `risk` lo que mueva dinero o datos ajenos.
- Se ha probado con agentes de verdad en dos ideas sobre una aplicación inventada, en Windows. Los pull requests y la publicación, solo con un GitHub de mentira.

## De dónde sale

Las instrucciones y skills adaptan ideas de proyectos con licencia MIT o Apache 2.0: ECC, Superpowers, BMAD Method, OpenSpec, gstack y las skills de Matt Pocock, Addy Osmani y Anthropic. Cada archivo de `skills` nombra sus fuentes, y las licencias están en [avisos](AVISOS.md).

## Licencia

[MIT](LICENSE).
