import type { Role } from './config.ts';
import { type StepName, STEPS } from './handoffs.ts';
import { brainText } from './models.ts';
import { instructionFiles, STEP_SKILLS } from './skills.ts';

interface About {
  readonly name: string;
  readonly does: string;
  /** Lo que el programa le impide. */
  readonly never: string;
}

const AGENTS: Readonly<Record<Role, About>> = {
  planner: { name: 'Planificador', does: 'Convierte tu idea en una especificación con preguntas y después la divide en tickets.', never: 'Decidir por ti, ni entregar criterios que no se puedan comprobar.' },
  researcher: { name: 'Investigador', does: 'Busca en internet datos del negocio y compara opciones. El programa abre cada página y confirma la frase citada.', never: 'Ver el código ni los datos delicados del proyecto.' },
  architect: { name: 'Arquitecto', does: 'Compara formas de construir algo y vuelve la que escoges tipos y reglas que se comprueban solas.', never: 'Cambiar un contrato sin tu aprobación.' },
  testAuthor: { name: 'Autor de pruebas', does: 'Escribe la prueba de cada criterio antes de que exista el código, y la regla que evita un error ya visto.', never: 'Ver la implementación.' },
  designer: { name: 'Diseñador', does: 'Dibuja tres pantallas para que escojas, las revisa ya abiertas y escribe el estilo del proyecto.', never: 'Tocar el código de la aplicación, ni cambiar un estilo que ya aprobaste sin que lo pidas.' },
  builder: { name: 'Constructor', does: 'Construye el ticket, servidor y pantalla.', never: 'Ver las pruebas de aceptación de su ticket, ni tocar contratos, reglas o carpetas ajenas.' },
  qa: { name: 'QA', does: 'Usa la aplicación en un navegador vacío y reúne evidencia de cada criterio.', never: 'Leer la nota del constructor, ni salir de la aplicación.' },
  red: { name: 'Equipo rojo', does: 'Lee el cambio como lo haría un atacante y señala qué protección falta.', never: 'Tocar algo fuera de la copia de prueba.' },
  blue: { name: 'Equipo azul', does: 'Comprueba cada sospecha del equipo rojo con una prueba y propone la defensa.', never: 'Dar por cierto un hueco que ninguna prueba confirma.' },
  releaser: { name: 'Encargado de publicación', does: 'Escribe los archivos de GitHub Actions para tus tecnologías y dice cómo se publica y se vuelve atrás.', never: 'Publicar ni ver una clave. Los pull requests y la publicación los hace el programa.' },
  evaluator: { name: 'Evaluador', does: 'Mide a los demás agentes con casos conocidos y propone cambios a sus instrucciones.', never: 'Aplicar un cambio: lo decides tú.' },
};

const EXPLORING = '`explorar-app`, `explorar-celular` o `explorar-consola`, según lo que se pueda abrir';

const TOOLS = { web: 'buscar y abrir páginas en internet', read: 'leer y buscar en el código', edit: 'leer el código y escribir en las carpetas de su paso' } as const;
/** Lo que se suma según el ticket. */
const SOMETIMES: Partial<Record<StepName, string>> = {
  tests: '`pruebas-de-pantalla` o `pruebas-de-celular` si hay pantalla y `casos-de-abuso` si aplica un mal uso',
  verify: EXPLORING,
  whole: EXPLORING,
  attack: EXPLORING,
  screens: '`direccion-visual` si todavía no hay un estilo o pediste otro, y una guía si la pantalla es de datos, tienda, trámite, celular, asistente de IA o lectura (`tipo-…`)',
  evidence: '`fuentes-cientificas` si es la arquitectura de todo el proyecto',
  design: '`arquitectura-completa` si es la de todo el proyecto, o `que-libreria` si usa React',
  build: '`backend` y `frontend`, según lo que toque el ticket',
};
const EXTRA: Partial<Record<StepName, string>> = {
  verify: 'un navegador aparte (Playwright MCP) que solo llega a la aplicación',
  whole: 'el mismo navegador aparte',
  attack: 'un navegador aparte y peticiones directas, solo a la aplicación. Apagado por defecto',
  build: 'los controles del proyecto, que el programa corre antes de aceptar su entrega (hook `Stop`)',
};
const FIXED: Partial<Record<StepName, readonly string[]>> = { design: ['decidir-arquitectura'], evidence: ['investigar'], tests: ['diseno-de-pruebas'], verify: ['revision-con-evidencia'], whole: ['revision-con-evidencia'], attack: ['ataque'], screens: ['proponer-pantallas'], ...STEP_SKILLS };

function stepText(step: StepName): string {
  const { role, tools, receives, artifact, usedBy } = STEPS[step];
  const skills = [...(FIXED[step] ?? []).map((name) => `\`${name}\``), ...(SOMETIMES[step] === undefined ? [] : [SOMETIMES[step]])];
  const names: Readonly<Record<string, string>> = { persona: 'tú', programa: 'el programa' };
  return [
    `### ${step}: ${artifact}`,
    `- **Recibe:** ${Object.keys(receives.shape).map((name) => `\`${name}\``).join(', ')}`,
    `- **Lo usa:** ${usedBy.map((user) => names[user] ?? AGENTS[user as Role].name.replace(/^[A-Z](?=[a-z])/, (first) => first.toLowerCase())).join(', ')}`,
    `- **Puede:** ${[TOOLS[tools], ...(EXTRA[step] === undefined ? [] : [EXTRA[step]])].join('; ')}`,
    `- **Modelo:** ${brainText(step)}`,
    `- **Skills:** ${skills.join(', ') || 'ninguna'}`,
    `- **Instrucciones:** ${instructionFiles(role, step).slice(0, 2).map((file) => `[${file.replace('agents/', '')}](../${file})`).join(', ')}`,
  ].join('\n');
}

/** La página de los agentes sale del código, así que no puede quedar desactualizada. */
export function catalogText(exists: (file: string) => boolean): string {
  const steps = Object.keys(STEPS) as StepName[];
  const sections = (Object.keys(AGENTS) as Role[]).map((role) => {
    const { name, does, never } = AGENTS[role];
    return `## ${name}\n\n${does}\n\n**Nunca puede:** ${never.charAt(0).toLowerCase()}${never.slice(1)}\n\n${steps.filter((step) => STEPS[step].role === role).map(stepText).join('\n\n')}`;
  });
  const text = `# Los agentes\n\nEsta página la genera \`npm run docs\` a partir del código. Todos leen también [_comun.md](../agents/_comun.md). Ninguno tiene terminal.\n\nLas skills las escoge el programa: el agente recibe las de su paso y no carga las demás. Cada skill nombra sus fuentes al final, y esa parte no llega al agente.\n\n${sections.join('\n\n')}\n`;
  return text.replace(/(, )?\[[\w.]+\]\(\.\.\/(agents\/[\w.]+)\)/g, (link, _comma, file: string) => (exists(file) ? link : ''));
}
