# Software factory

El código controla el flujo. Los agentes proponen y construyen dentro de sus límites. Una persona decide qué se construye y qué se integra.

## Flujo

1. `plan`: un agente convierte un pedido o una especificación en tickets.
2. `approve`: tú lees el ticket y lo apruebas. Si cambia después, la aprobación deja de valer.
3. `run`: un agente escribe las pruebas y otro construye sin verlas. El programa ejecuta los controles y un tercer agente busca fallos. El resultado queda en la rama `factory/T001`.
4. Tú revisas la rama y la integras.
5. `close`: si hubo fallos en el camino, exige una prueba o regla nueva que evite repetirlos.

## Uso

Necesitas Node 22.18 o superior, Git y [Claude Code](https://code.claude.com/docs) con la sesión iniciada.

```bash
npm ci
npm run check
npm run factory -- plan "Quiero ..."
npm run factory -- approve T001
npm run factory -- run T001
npm run factory -- close T001 --guard tests/unit/ejemplo.test.ts
```

Los controles, permisos, modelos y topes están en `factory.config.json`. La fábrica lee ese archivo del último commit, así que un cambio debe estar guardado en Git para tener efecto.

En las rutas, un patrón que empieza con `!` excluye archivos. Por ejemplo, `["lib/**", "!**/*.test.ts"]` deja editar `lib` sin tocar sus pruebas.

## Responsabilidades

| Carpeta | Hace | No puede |
| --- | --- | --- |
| `src/core` | Decide: riesgo, permisos, formatos y topes | Usar disco, procesos o red |
| `src/workflow` | Ordena los pasos | Conocer Git o Claude |
| `src/adapters` | Habla con Git, Claude Code y la terminal | Decidir el orden |
| `agents` | Instrucciones cortas de cada rol | Repetir reglas que ya aplica el código |

El linter comprueba los límites entre carpetas.

## Límites actuales

- Los agentes no tienen terminal, pero los controles ejecutan en tu computador el código que ellos escriben. Úsala solo en proyectos tuyos y sin credenciales de producción.
- El verificador lee el código; todavía no abre la aplicación en un navegador.
- La fábrica no abre el pull request ni integra cambios.
