const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Quita las carpetas de este computador de un texto que va a salir de él: suelen llevar el nombre de la persona. */
export function withoutFolders(text: string, folders: readonly string[]): string {
  // La carpeta más larga primero: la del proyecto suele estar dentro de la de la persona.
  return [...folders].filter((folder) => folder.length > 1).sort((a, b) => b.length - a.length)
    .reduce((clean, folder) => clean.replace(new RegExp(folder.split(/[\\/]+/).map(escape).join('[\\\\/]+'), 'gi'), '…'), text);
}
