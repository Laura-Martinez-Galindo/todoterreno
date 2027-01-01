# Aplicaciones de escritorio

Separa la parte que toca el computador de la que dibuja la ventana.

- **La ventana no tiene permisos.** Con Electron, deja `contextIsolation` y `sandbox` encendidos y `nodeIntegration` apagado. Con Tauri, da solo los permisos que usa cada ventana.
- **El puente** expone acciones con nombre propio, como `guardarPedido`, nunca `ipcRenderer` ni «leer cualquier archivo». Cada mensaje se valida: quién lo manda, qué trae y a qué carpeta apunta.
- **No abre páginas de otros** dentro de la ventana. `shell.openExternal` solo con direcciones que escribió el proyecto.
- **Archivos de la persona:** guarda primero en un archivo temporal y después reemplaza, para que un corte no dañe el original. Avisa antes de cerrar con cambios sin guardar.
- **Datos propios** en la carpeta que da el sistema para eso, no junto al programa.
- **Trabajo pesado** fuera del proceso que atiende la ventana, con avance y forma de cancelar.
- **Dos ventanas o dos copias abiertas** no se pisan los datos.
- **Permisos y reglas del negocio** se comprueban en la parte que toca el computador o en el servidor, no en la ventana.
- **Costumbres del sistema:** atajos de siempre, tamaño de ventana recordado y que sirva a 125 y 150 % de escala.

## Fuentes
- Electron, seguridad: https://electronjs.org/docs/latest/tutorial/security
- Microsoft, WebView2: https://learn.microsoft.com/microsoft-edge/webview2/concepts/webview-features-flags
