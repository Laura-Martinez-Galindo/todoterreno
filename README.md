<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/portada-oscuro.svg">
  <img src="docs/img/portada-claro.svg" width="100%" alt="Todoterreno. Tú decides el camino. Once agentes lo recorren.">
</picture>
</p>

**Todoterreno convierte una idea en software probado, dentro de tu propio repositorio.** Corre en tu computador con [Claude Code](https://code.claude.com/docs) y sirve para distintos proyectos: lo particular de cada uno se guarda en ese proyecto, no aquí.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/camino-oscuro.svg">
  <img src="docs/img/camino-claro.svg" width="100%" alt="El camino: 1, cuentas tu idea. 2, los agentes arman el plan: investigan y te dan opciones. 3, escoges y apruebas. 4, los agentes construyen y prueban, y corrigen lo que falle. 5, decides si sale, con la evidencia a la vista.">
</picture>
</p>

## Por qué confiar en el resultado

- **Nadie se califica a sí mismo.** Un agente escribe las pruebas sin ver el código y otro construye sin ver esas pruebas. Un tercero usa la aplicación en un navegador.
- **Las reglas son programa, no promesas.** El orden, los permisos y los controles los hace cumplir el código. Un agente no se los puede saltar.
- **El contexto es para tu código.** Cada agente recibe solo lo de su paso.
- **Aprende de sus errores.** Un fallo que se escapó se convierte en una prueba, si tú la aceptas.

## Empieza

Necesitas Node 22.18 o superior, Git, Chrome o Edge, y Claude Code 2.1.316 o superior con la sesión iniciada. Para abrir pull requests, también [GitHub CLI](https://cli.github.com).

**1. Instálala una sola vez**

```bash
git clone https://github.com/Laura-Martinez-Galindo/todoterreno.git
cd todoterreno
npm ci
npm link
```

`npm link` deja el comando `factory` disponible en cualquier carpeta. Para actualizarla: `git pull` y `npm ci`.

**2. Prepara tu proyecto**

En su carpeta, que debe tener Git. Si el repositorio está vacío, primero [decides con qué construirlo](docs/como-funciona.md#un-proyecto-desde-cero):

```bash
factory preparar     # detecta tus tecnologías y te hace seis preguntas
                     # revisa los archivos que creó y guárdalos en Git
factory revisar      # comprueba que los agentes no salgan de su carpeta
factory equipar      # opcional: investiga tu negocio y tú decides qué queda
```

**3. Háblale a Claude Code**

```bash
factory conectar     # una vez por proyecto y por computador
```

Abre Claude Code en esa carpeta, en una conversación nueva, y dile qué quieres construir. Él corre la fábrica y te pregunta en el chat cuando algo te toca a ti. Puedes hacer este paso antes que el anterior: también sabe preparar el proyecto. [Qué asegura el programa y qué no](docs/como-funciona.md#manejarla-desde-el-chat).

**O manéjala tú desde la terminal**

```bash
factory pedir "Quiero que mis clientes puedan cancelar una cita"
factory decidir      # respondes, escoges y apruebas
factory seguir       # los agentes avanzan hasta tu siguiente decisión
```

Si algo que ya existe falla, usa `factory arreglar "Al cancelar dos veces se cobra doble"`: va directo a la causa y al arreglo.

Repite `decidir` y `seguir` hasta terminar. Con `factory estado` ves qué falta y a quién le toca.

> [!IMPORTANT]
> Los commits salen con el nombre y el correo que tenga Git en ese proyecto. Si es público, usa el [correo privado que te da GitHub](https://docs.github.com/es/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address).

## El equipo

| Agente | Qué hace |
| --- | --- |
| **Planificador** | Convierte tu idea en preguntas, requisitos y tareas pequeñas |
| **Investigador** | Busca opciones y las trae con sus fuentes |
| **Arquitecto** | Te hace aprobar qué debe cumplir el producto, compara arquitecturas con estudios y normas, y protege la que escoges con reglas en código |
| **Autor de pruebas** | Escribe pruebas que fallan hasta que el cambio funcione |
| **Diseñador** | Dibuja tres pantallas para que escojas, las mira ya abiertas y guarda el estilo |
| **Constructor** | Escribe el código, tanto pantallas como servidor |
| **QA** | Usa la aplicación y guarda capturas de cada criterio |
| **Equipo rojo** | Busca huecos de seguridad en los cambios delicados |
| **Equipo azul** | Confirma cada hueco con una prueba y dice cómo cerrarlo |
| **Encargado de publicación** | Prepara los controles de GitHub. Nunca ve tus claves |
| **Evaluador** | Mide a los demás para mejorar sus instrucciones |

Las instrucciones, herramientas, permisos y skills de cada uno están en [los agentes](docs/agentes.md).

## Adáptala a tu proyecto

`preparar` crea lo básico. Funciona también en un repositorio vacío: ahí primero decides repositorios y tecnologías. Entre más completes, menos adivinan los agentes:

| Qué | Dónde |
| --- | --- |
| Tu negocio, datos delicados y reglas | `ficha.md` |
| Tipos, linter y pruebas que todo cambio debe pasar | `gates` |
| Cómo abrir la aplicación para que QA la use | `app` |
| Lo que mueve dinero o datos ajenos | `risk` |
| Normas y documentos que un agente debe conocer | `resources` |
| Servicios externos, por MCP | `mcp` |
| Colores, letras y espacios | `DESIGN.md` |
| Pull requests y publicación | `release` |

Salvo `ficha.md` y `DESIGN.md`, todo va en `factory.config.json`. Cada campo está explicado en [configuración](docs/configuracion.md). `preparar` reconoce Node, Python, Go, Rust, Java, Kotlin, .NET, PHP, Ruby, Flutter y Android. Para cualquier otra le das los comandos. [Qué está comprobado en cada una y qué no](docs/tecnologias.md).

<details>
<summary><strong>Más comandos</strong></summary>

| Comando | Para qué |
| --- | --- |
| `factory anotar "..."` | Dejar algo para planearlo después. No gasta |
| `factory volver "..."` | Decir qué está mal en lo publicado y volver a la versión anterior |
| `factory salud` | Ver dónde se traba, cuánto cuesta y cuánto contexto no es código |
| `factory mejorar qa` | Medir a un agente y proponer cambios a sus instrucciones |
| `factory mejoras` | Ver esas propuestas con sus resultados y decidir |

</details>

## Antes de usarla

- Los controles ejecutan el código que escriben los agentes. Con [Docker](docs/como-funciona.md#aislar-el-código-de-los-agentes) corre aislado: `preparar` lo configura si lo encuentra. Sin Docker, corre con tus permisos. En ambos casos, no uses claves de producción.
- El equipo rojo entra si el riesgo es alto o si el programa reconoce que el cambio toca dinero, permisos, datos personales o una parte delicada del código. Puede no reconocerla. Marca en `risk` lo que te importe.
- Une los cambios desde `factory decidir`. Si usas *squash* en GitHub, la fábrica no los reconoce.
- Se ha probado con agentes reales en Windows: en una aplicación inventada y en un [pull request real](https://github.com/Laura-Martinez-Galindo/todoterreno/pull/1) de este repositorio. La publicación automática solo se ha probado de forma simulada.

## Más

[Cómo funciona por dentro](docs/como-funciona.md) · [Los agentes](docs/agentes.md) · [Configuración](docs/configuracion.md)

Las instrucciones y skills adaptan ideas de ECC, Superpowers, BMAD Method, OpenSpec, gstack y las skills de Matt Pocock, Addy Osmani y Anthropic. Sus licencias están en [avisos](AVISOS.md). Las letras de las imágenes son [Overpass](https://github.com/RedHatOfficial/Overpass), con licencia SIL OFL 1.1.

Licencia [MIT](LICENSE).
