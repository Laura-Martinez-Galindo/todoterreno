/** Las tareas llegan en el orden en que se crearon. */
export function lista(tareas) {
  if (tareas.length === 0) return 'No hay tareas.';
  return tareas.map(({ texto, terminada }) => `${terminada ? '[x]' : '[ ]'} ${texto}`).join('\n');
}
