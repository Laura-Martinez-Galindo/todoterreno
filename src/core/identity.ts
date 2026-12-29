const MACHINE = /anthropic|\bclaude\b|\[bot\]/i;

/** Los commits salen a nombre de quien trabaja en el proyecto. Devuelve qué lo impide, o null. */
export function identityProblem(name: string, email: string): string | null {
  const how = 'Escríbelo en este proyecto: git config user.name "Tu Nombre" y git config user.email "tu-correo". Si el repositorio es público, usa el correo privado que te da GitHub en Settings, Emails.';
  if (name.trim() === '' || email.trim() === '') return `Git no sabe quién eres, y los commits deben salir a tu nombre. ${how}`;
  if (MACHINE.test(name) || MACHINE.test(email)) return `Los commits saldrían a nombre de «${name}», no al tuyo. ${how}`;
  return null;
}
