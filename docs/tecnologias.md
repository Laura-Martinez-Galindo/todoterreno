# Con qué tecnologías trabaja

Los agentes pueden escribir en cualquier lenguaje. Lo que cambia es cuánto comprueba el programa por su cuenta:

1. **Instalar y correr los controles y las pruebas.** Sin esto no se construye nada.
2. **Usar la aplicación como una persona.** Sin esto, QA solo lee el código, y lo dice en su informe.
3. **Conocer la tecnología.** El programa le da a cada agente la guía de su caso (página, celular, escritorio o consola) y lo que `equipar` encontró en la documentación oficial. Cada uno abre solo lo que su tarea pide.

## Qué está comprobado

«Comprobado» quiere decir que se corrió el recorrido completo: la prueba nace en rojo, una solución equivocada no pasa y la correcta sí. Ese recorrido usa agentes simulados y se repite en GitHub con cada cambio de la fábrica.

| Proyecto | `preparar` lo configura | Recorrido completo | QA lo usa |
| --- | --- | --- | --- |
| Node y TypeScript | Sí | Linux, Windows y aislado con Docker | Sí, en un navegador |
| Python, Go, Rust, PHP, Ruby, .NET y Java (Maven, Gradle) | Sí | Linux, Windows y aislado con Docker | Sí, si es una página o una API y completas `app` |
| Kotlin sin Android | Sí | No, solo su configuración | Igual que arriba |
| Flutter | Sí | Linux y Windows | Sí, en un emulador de Android |
| Android nativo, React Native y Expo | Sí | No, solo su configuración | Las mismas manos del emulador, sin comprobar con ellos |
| Electron | Sí | No, solo su configuración | Sí, en Linux y Windows |
| Tauri y otras ventanas hechas con páginas | Con `commands` | No | Debería, si abren un puerto de depuración; sin comprobar |
| Programas de consola | Según su lenguaje | Según su lenguaje | Sí |
| Cualquier otra | Con `commands` | No | Si es una página, una API, Android o consola |

**Lo que no cubre:**

- **iPhone.** Compilar y usar una aplicación de iOS necesita un Mac. Lo que Flutter o React Native comparten con Android sí queda probado ahí.
- **Ventanas de Windows que no son páginas** (WPF, WinForms, Qt). Sus pruebas corren, pero QA solo lee el código.
- **Un celular físico.** El programa solo usa emuladores, y nunca toca un aparato conectado. Cámara, Bluetooth, huella y rendimiento real los pruebas tú.
- **Aislar Flutter y Android.** No hay imagen oficial de Docker para ellos. Para aislarlos, arma una y ponla en `isolation.image`; si no, su código corre con tus permisos.
- **Aislar sin Docker, en Windows,** otra cosa que no sea Node. No se ha comprobado.

## Qué debes tener instalado

Las herramientas de tu lenguaje, las mismas que usarías sin la fábrica. Para Android, además, Android Studio con un emulador creado en «Device Manager». El programa abre ese emulador sin ventana y en modo de solo lectura: tus datos en él no cambian.

## Una tecnología que `preparar` no conoce

Busca en su documentación oficial cómo se instala y cómo corre sus pruebas. Escribe un archivo `.json` y corre `factory preparar --archivo <archivo>`. También sirve para corregir algo que `preparar` dedujo mal: lo que escribas aquí gana.

```json
{
  "business": "Inventario de una ferretería en Colombia. Lo usan los vendedores",
  "commands": {
    "setup": "mix deps.get",
    "gates": [
      { "name": "compilar", "run": "mix compile --warnings-as-errors" },
      { "name": "pruebas", "run": "mix test" }
    ],
    "acceptance": {
      "run": "mix test test/acceptance",
      "one": null,
      "paths": ["test/acceptance/**"]
    },
    "lessons": { "run": "mix test test/lessons", "paths": ["test/lessons/**"] }
  }
}
```

- **`setup`** instala las librerías. Una copia nueva del proyecto debe quedar lista con ese comando.
- **`gates`** son los controles. Cada uno sale con un código distinto de 0 si algo falla.
- **`acceptance.one`** corre solo las pruebas cuyo nombre contiene `{name}`. Con él, el programa comprueba cada prueba por separado. `null` si la herramienta no puede.
- **`acceptance.separator`** es `"_"` donde el nombre de una prueba es una función, como en Python o Go. Así se llaman `T001_C1` y no `T001-C1`.
- `app`, `platform`, `contracts` y `profiles` también se pueden poner aquí. Están explicados en [configuración](configuracion.md).

## Cómo abrir cada aplicación

Una página o una API:

```json
{ "start": "npm run dev", "url": "http://localhost:3000/" }
```

Android. `build` crea el `.apk` desde cero. `device` es el nombre del emulador; sin él, usa el primero. `server` abre lo que la aplicación necesite en este computador, y adentro del emulador se llega a él por la misma dirección:

```json
{
  "kind": "android",
  "build": "flutter build apk --debug",
  "apk": "build/app/outputs/flutter-apk/app-debug.apk",
  "package": "com.negocio.pedidos",
  "server": { "start": "npm run api", "url": "http://localhost:4000/" }
}
```

Una ventana de Electron. `start` debe abrir ese puerto de depuración:

```json
{ "kind": "escritorio", "start": "npx electron . --remote-debugging-port=9333", "port": 9333 }
```

Un programa de consola. QA agrega los argumentos y corre en la copia del proyecto. Lo que el programa escriba ahí se borra al terminar:

```json
{ "kind": "consola", "run": "node dist/cli.js", "build": "npm run build" }
```
