const tareas = [];

/** Corre `trabajo` una vez al día a esa hora. Si falla, lo intenta otras dos veces. */
export const cadaDia = (hora, nombre, trabajo) => tareas.push({ hora, nombre, trabajo, ultima: null });

setInterval(async () => {
  const ahora = new Date();
  const hora = ahora.toTimeString().slice(0, 5);
  const dia = ahora.toDateString();
  for (const tarea of tareas.filter((una) => una.hora === hora && una.ultima !== dia)) {
    // `ultima` vive en memoria: si el servidor se reinicia en ese minuto, la tarea corre otra vez.
    tarea.ultima = dia;
    for (let intento = 1; intento <= 3; intento++) {
      if (await tarea.trabajo().then(() => true, () => false)) break;
    }
  }
}, 20_000);
