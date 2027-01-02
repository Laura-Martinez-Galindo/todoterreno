# Configuración

`factory.config.json` se lee del último commit, así que un cambio debe estar guardado en Git para tener efecto.

- **`gates`**: controles propios del proyecto, en orden. Vacío solo en un proyecto nuevo: se puede planear y decidir, pero no construir.
- **`isolation`**: `{ "image": "..." }` corre los controles y la aplicación en un contenedor de Docker. `{ "windows": true }` usa otra cuenta de Windows, sin Docker; está en prueba. Si el proyecto abre un programa que está en tu carpeta de usuario, agrégalo en `reads`, como `"reads": ["~/orthanc"]`: se puede leer, pero no cambiar. `null`: corren con tus permisos, y `preparar` respeta ese `null` si lo escribiste tú. Lo que cambia está en [cómo funciona](como-funciona.md#aislar-el-código-de-los-agentes). Con una base de datos, el proyecto la encuentra por su nombre:

  ```json
  {
    "image": "node:22-bookworm",
    "services": [{ "name": "db", "image": "postgres:17-alpine", "variables": { "POSTGRES_PASSWORD": "prueba" }, "ready": "pg_isready -h 127.0.0.1 -U postgres" }],
    "variables": { "DATABASE_URL": "postgres://postgres:prueba@db:5432/postgres" }
  }
  ```

  Solo datos de prueba: este archivo queda en Git.
- **`profiles`**: las partes del proyecto: qué carpetas permite cada una y qué skills carga el constructor. `factory:backend` usa la del motor; otra ruta se busca en el proyecto.
- **`contracts`**: archivos que solo cambia el arquitecto, con tu aprobación.
- **`risk`**: rutas de riesgo medio y alto. El riesgo decide qué apruebas y cuántas veces revisa QA.
- **`acceptance`**: `run` corre todas las pruebas de aceptación y `one` solo las que contienen `{name}`, por ejemplo `npx vitest run tests/acceptance -t "{name}"`. Sin `one`, el programa solo comprueba que falle el conjunto.
- **`acceptance.e2e`**: dónde van las pruebas de la aplicación completa, por ejemplo `["tests/acceptance/e2e/**"]`. Con este campo, cada criterio que se ve en pantalla debe tener la suya. `acceptance.run` debe correrlas también.
- **`acceptance.separator`**: une el ticket y el criterio en el nombre de cada prueba. `-` da `T001-C1`; `_` da `T001_C1`, para los lenguajes donde el nombre es una función.
- **`app`**: cómo abrir la aplicación para que QA la use, por ejemplo `{ "start": "npm run dev", "url": "http://localhost:3000/" }`. También puede ser un emulador de Android, una ventana de escritorio o un programa de consola: [los ejemplos](tecnologias.md#cómo-abrir-cada-aplicación). Una página acepta `browser` (`chrome` o `msedge`), `waitSeconds` y `allowedHosts`. Sin este campo, QA solo lee el código y lo dice en su informe.
- **`platform`**: `celular`, `escritorio` o `consola`, si no se usa en un navegador. Decide qué guía recibe cada agente. `preparar` la completa.
- **`resources`**: lo que un agente debe conocer de este proyecto. El investigador solo recibe páginas, y los demás solo archivos:

  ```json
  [{ "where": "docs/conocimiento/iva.md", "about": "Cómo se redondea el IVA. Ábrelo si calculas un cobro", "agents": ["builder", "testAuthor"] }]
  ```

- **`mcp`**: servidores MCP y quién los usa. `env` lleva nombres de variables, nunca valores. Lo que no esté en `tools` se niega. Un servidor corre con tus permisos: agrega solo los que conozcas y, si se puede, de solo lectura.

  ```json
  { "pagos": { "command": "npx", "args": ["-y", "servidor-de-pagos@1.2.3"], "env": ["PAGOS_SOLO_LECTURA"], "tools": ["buscar_pago"], "agents": ["architect"] } }
  ```

- **`agents`**: opcional. Cada paso ya trae el modelo y el esfuerzo que necesita, y salen en [los agentes](agentes.md). Para cambiar uno: `{ "builder": { "model": "opus", "effort": "medium", "maxUsd": 3 } }`. El `opus` o `sonnet` sin `effort` que `preparar` escribía antes no cuenta como elección tuya.
- **`limits`**: intentos, revisiones abiertas, tamaños y gasto por sesión.

Un patrón que empieza con `!` excluye archivos. Las aprobaciones, la configuración y `.github` están protegidas siempre.
