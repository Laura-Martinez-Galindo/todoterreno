import { misuseText } from './misuse.ts';
import type { Decision, Run, Spec, Ticket } from './artifacts.ts';
import type { Lesson } from './lessons.ts';
import type { Config } from './config.ts';
import type { Missing } from './detector.ts';
import { unpublished } from './outside.ts';
import type { PersonAction, State, TicketState } from './state.ts';
import { noteText } from './inbox.ts';
import { lastLive, type Pipeline } from './release.ts';
import { matches, realRisk } from './policy.ts';
import { screensText } from './screens.ts';
import { wholeText } from './whole.ts';

const RISK = { low: 'bajo', medium: 'medio', high: 'alto' } as const;
const list = (items: readonly string[]): string => items.map((item) => `- ${item}`).join('\n') || '- (nada)';

export function missingText({ agent, person, notices }: Missing): string {
  const parts = [
    ...(person.length > 0 ? [`Espera tu decisión:\n${list(person.map(({ text, action }) => `${action.id}: ${text}`))}`] : []),
    ...(agent.length > 0 ? [`Lo harán los agentes:\n${list(agent.map(({ text }) => text))}`] : []),
    ...(notices.length > 0 ? [`Avisos:\n${list(notices)}`] : []),
  ];
  return parts.join('\n\n') || 'No falta nada.';
}

/** Lo que una persona necesita leer para decidir, según lo que se le pregunta. */
export function decisionText(state: State, { kind, id }: PersonAction, changed: readonly string[]): string {
  const { config } = state;
  const show: Record<PersonAction['kind'], () => string> = {
    choose: () => optionsText(decisionOf(state, id)),
    'review-contracts': () => contractsText(decisionOf(state, id), changed),
    'approve-spec': () => specText(state.specs.find(({ spec }) => spec.id === id)?.spec, config),
    'approve-ticket': () => `${ticketText(ticketOf(state, id).ticket, config)}${stoppedText(ticketOf(state, id).run)}`,
    'choose-screen': () => screensText(required(state.screens.find((entry) => entry.id === id)), previewPage(id)),
    'review-ticket': () => changeText(ticketOf(state, id), changed, config),
    'review-lesson': () => lessonText(state.lessons.find(({ lesson }) => lesson.id === id)?.lesson, changed),
    'review-style': () => `${required(state.style.draft ?? undefined).summary}\n\nMira los colores y las letras en: ${previewPage('estilo')}\n\nDesde ahora, toda pantalla nueva lo sigue.\n\nArchivos:\n${list(changed)}`,
    'review-pipeline': () => pipelineText(required(state.pipeline.draft ?? undefined), changed),
    publish: () => publishText(state),
    rollback: () => rollbackText(state, id),
    unstick: () => unstickText(ticketOf(state, id)),
    'plan-note': () => noteText(required(state.notes.find((note) => note.id === id))),
  };
  return show[kind]();
}

const previewPage = (id: string): string => `.factory/pantallas/${id}/index.html`;

const contractsText = ({ id, contracts }: Decision, changed: readonly string[]): string =>
  `Contratos de ${id}: ${contracts?.summary ?? ''}\n\nReglas que el programa cuidará. Cada una detectó un ejemplo que la rompe:\n${list(contracts?.rules ?? [])}\n\nLo que ningún programa puede comprobar y te toca cuidar:\n${list(contracts?.unchecked ?? [])}\n\nArchivos:\n${list(changed)}\n\nRama: factory/${id}`;

function required<T>(item: T | undefined): T {
  if (item === undefined) throw new Error('No existe.');
  return item;
}
const decisionOf = (state: State, id: string): Decision => required(state.decisions.find(({ decision }) => decision.id === id)).decision;
const ticketOf = (state: State, id: string): TicketState => required(state.tickets.find(({ ticket }) => ticket.id === id));

type Option = NonNullable<Decision['proposal']>['options'][number];
const designLines = (option: Option): string[] =>
  'newPieces' in option ? [`   Piezas nuevas que mantener: ${option.newPieces.join(', ') || 'ninguna'}`, `   Qué falla primero: ${option.failure}`, `   Cuándo cambiaría de idea: ${option.revisit}`]
    : [];

const NOT_FOUND = { missing: 'LA PÁGINA NO DICE ESTO', closed: 'el programa no pudo leer la página: ábrela tú', broken: 'LA PÁGINA NO ABRE' } as const;
const proofLines = (option: Option, unproven: Decision['unproven']): string[] =>
  'facts' in option
    ? option.facts.map(({ claim, url, quote, stance, date }) => {
        const wrong = unproven.find((item) => item.url === url && item.quote === quote);
        return `   ${stance === 'for' ? 'A favor' : 'En contra'}: ${claim}\n     «${quote}» (${date}) ${url}${wrong === undefined ? '' : ` [${NOT_FOUND[wrong.proof]}]`}`;
      })
    : option.sources.map((source) => `   Fuente: ${source}`);

function optionsText({ question, proposal, unproven }: Decision): string {
  if (proposal === null) {
    return [question.question, question.context, `Qué cambia según tu respuesta: ${question.why}`, ...(question.suggestion === null ? [] : [`1. ${question.suggestion} (recomendada)`])]
      .filter((part) => part !== '')
      .join('\n\n');
  }
  const options = proposal.options.map((option, index) =>
    [
      `${index + 1}. ${option.name}: ${option.summary}`,
      `   Valor: ${option.value}`,
      `   Costo: ${option.cost}`,
      `   Riesgo: ${option.risk}`,
      `   Dificultad: ${option.difficulty}`,
      `   Cambiarla después: ${option.reversibility}`,
      ...designLines(option),
      ...proofLines(option, unproven),
    ].join('\n'),
  );
  return [question.question, ...options, `Recomendación: ${proposal.recommendation}`, `Sin confirmar:\n${list(proposal.unconfirmed)}`].join('\n\n');
}

/** Un número elige una opción; cualquier otro texto es la respuesta propia de la persona. */
export function chosenText({ proposal, question }: Pick<Decision, 'proposal' | 'question'>, reply: string): string {
  if (!/^\d+$/.test(reply)) return reply;
  if (proposal === null) return reply === '1' ? (question.suggestion ?? reply) : reply;
  const option = proposal.options[Number(reply) - 1];
  if (option === undefined) throw new Error(`No existe la opción ${reply}.`);
  return `${option.name}: ${option.summary}`;
}

function specText(item: Spec | undefined, config: Config): string {
  const spec = required(item);
  const { errors, permissions, emptyData, personalData, mobile, repeated } = spec.omissions;
  return [
    `${spec.id}: ${spec.title} (riesgo ${RISK[realRisk(spec, config.risk)]})`,
    spec.goal,
    `Sabrás que sirvió si: ${spec.success}`,
    `Lo que decidí sin preguntarte. Corrígelo si no es así:\n${list(spec.assumptions)}`,
    `Cómo funciona hoy:\n${list(spec.today.map(({ fact, file }) => `${fact} (${file})`))}`,
    `Requisitos:\n${list(spec.requirements.map(({ id, text }) => `${id}: ${text}`))}`,
    `Lo que suele olvidarse:\n${list([`Errores: ${errors}`, `Permisos: ${permissions}`, `Sin datos: ${emptyData}`, `Datos personales: ${personalData}`, `Celular: ${mobile}`, `Acción repetida: ${repeated}`])}`,
    `Queda fuera:\n${list(spec.outOfScope)}`,
  ].join('\n\n');
}

const unstickText = ({ ticket, run }: TicketState): string =>
  `${ticket.id}: ${ticket.title}\n\n${stoppedText(run).trim()}\n\nNo sigo gastando hasta que decidas. Puedes explicar qué cambiar, o aceptar para intentarlo otra vez si ya arreglaste la causa, como una herramienta que faltaba o la configuración.`;

/** Un ticket que vuelve una y otra vez gasta sin avanzar: la persona debe saberlo antes de aprobarlo de nuevo. */
const stoppedText = (run: Run | null): string =>
  run === null ? '' : `\n\nYa se detuvo ${run.round === 1 ? 'una vez' : `${run.round} veces`}. La última: ${run.reason}${run.round > 1 ? '\n\nSi el motivo se repite, no lo apruebes igual: explica qué cambiar o parte el pedido en algo más pequeño.' : ''}`;

function ticketText(ticket: Ticket, config: Config): string {
  return [
    `${ticket.id}: ${ticket.title} (riesgo ${RISK[realRisk(ticket, config.risk)]}; construye: ${ticket.profiles.join(' y ')})`,
    ticket.problem,
    `Criterios:\n${list(ticket.criteria.map(({ id, given, when, then }) => `${id}: ${given}. ${when}. ${then}`))}`,
    ...(ticket.misuse.length > 0 ? [`Si alguien lo usa mal:\n${list(misuseText(ticket))}`] : []),
    `Queda fuera:\n${list(ticket.outOfScope)}`,
    ...(ticket.newScreen === null ? [] : [`Vas a escoger entre tres pantallas antes de construir: ${ticket.newScreen}`]),
    ...(ticket.after.length > 0 ? [`Después de: ${ticket.after.join(', ')}`] : []),
  ].join('\n\n');
}

const pipelineText = ({ summary, secrets, person, rollback, thirdParty }: Pipeline, changed: readonly string[]): string =>
  [
    summary,
    `Lo que solo puedes hacer tú, en orden:\n${list(person)}`,
    `Claves que debes guardar. Nunca las escribas aquí ni en el código:\n${list(secrets.map(({ name, where, why }) => `${name}: ${why}. Dónde: ${where}`))}`,
    `Volver atrás: ${rollback}`,
    ...(thirdParty.length > 0 ? [`Ojo: usa acciones de terceros. Comprueba quién las mantiene:\n${list(thirdParty)}`] : []),
    `Archivos:\n${list(changed)}`,
  ].join('\n\n');

function publishText(state: State): string {
  const waiting = unpublished(state);
  const items = state.tickets.filter(({ ticket }) => waiting.includes(ticket.id));
  const delicate = items.flatMap(({ run }) => run?.notices ?? []);
  const returned = state.releases.filter(({ status, tickets }) => status === 'reverted' && tickets.some((id) => waiting.includes(id)));
  const { url, version, rollback } = required(state.config.release?.production ?? undefined);
  return [
    `Llega a ${url}:\n${list(items.map(({ ticket }) => `${ticket.id}: ${ticket.title}`))}`,
    ...returned.map(({ id, tickets, detail }) => `⚠️ Esto vuelve a publicar ${tickets.join(', ')}, que ya se devolvió en ${id}: ${detail}\nSi todavía no se corrigió, no lo publiques. Pide la corrección con: factory pedir "..."`),
    ...state.wholes.filter(({ tickets }) => tickets.some((id) => waiting.includes(id))).map(wholeText),
    ...(delicate.length > 0 ? [`Ojo con esto:\n${list(delicate)}`] : []),
    version === null ? 'El programa verá si abre, pero no puede saber qué versión quedó: falta `version` en la configuración.' : 'El programa esperará a que la aplicación muestre esta misma versión.',
    rollback === null || lastLive(state.releases) === undefined ? 'Si sale mal, la fábrica no puede volver atrás sola.' : 'Si sale mal, podrás volver a la versión anterior. Los datos que cambien no se recuperan.',
  ].join('\n\n');
}

function rollbackText({ releases }: State, id: string): string {
  const { detail, tickets } = required(releases.find((release) => release.id === id));
  const previous = lastLive(releases);
  return [detail, `Traía: ${tickets.join(', ')}`, previous === undefined ? 'No hay una versión anterior publicada por la fábrica.' : `Si aceptas, vuelve ${previous.id}. Los datos que ya cambiaron siguen como quedaron.`, 'Si prefieres dejarla, explica por qué.'].join('\n\n');
}

/** Descripción del pull request: lo mismo que se comprobó, para quien lo lea en GitHub. */
export function pullText(ticket: Ticket, { deliveries, reports, notices, failures }: Run): string {
  const evidence = reports.flatMap(({ criteria }) => criteria);
  return [
    ticket.problem,
    `## Qué cambia\n${list(deliveries.map(({ summary }) => summary))}`,
    `## Cómo se comprobó\n${list(ticket.criteria.map(({ id, given, when, then }) => `**${id}** ${given}. ${when}. ${then}${evidence.filter(({ criterion }) => criterion === id).map((item) => `\n  - ${item.evidence}`).join('')}`))}`,
    ...(notices.length > 0 ? [`## Para mirar con cuidado\n${list(notices)}`] : []),
    `Los controles devolvieron este cambio ${failures.length} vez(es) antes de quedar listo. Lo integra una persona desde la fábrica, no el botón de GitHub.`,
  ].join('\n\n');
}

function securityText(run: Run | null): string[] {
  const { sensitive, breaches, attacks } = required<Run>(run ?? undefined);
  return [
    ...(sensitive.length > 0 ? [`Partes delicadas para la seguridad:\n${list(sensitive)}`] : []),
    ...(breaches.length > 0 ? [`Huecos de seguridad que se confirmaron y ya se cerraron:\n${list(breaches.map(({ category, goal }) => `${category}: ${goal}`))}`] : []),
    ...(attacks.length > 0 ? [`Último intento del equipo rojo:\n${list(attacks.map(({ category, goal, result, evidence: seen }) => `${category} (${result === 'untested' ? 'no se probó' : 'resistió'}): ${goal}. ${seen}`))}`] : []),
  ];
}

function changeText({ ticket, run }: TicketState, changed: readonly string[], config: Config): string {
  const { deliveries, reports, failures, unnoticed, notices, pull } = required<Run>(run ?? undefined);
  const critical = changed.filter((path) => matches(path, config.risk.high));
  const shots = reports.flatMap(({ criteria }) => criteria.flatMap(({ screenshots }) => screenshots)).length;
  const evidence = reports.flatMap(({ criteria }) => criteria.map((c) => `${c.criterion} (${c.method === 'app' ? 'usando la app' : 'leyendo el código'}): ${c.evidence}`));
  return [
    `${ticket.id}: ${ticket.title}`,
    `Qué se hizo:\n${list(deliveries.map(({ summary }) => summary))}`,
    `Dudas del constructor:\n${list(deliveries.flatMap(({ doubts }) => doubts))}`,
    `Evidencia de QA:\n${list(evidence)}`,
    ...(shots > 0 ? [`Capturas: .factory/evidence/${ticket.id}`] : []),
    ...(notices.length > 0 ? [`Ojo con esto:\n${list(notices)}`] : []),
    ...securityText(run),
    ...(unnoticed.length > 0 ? [`Líneas que ninguna prueba vigila. QA las revisó con cuidado:\n${list(unnoticed)}`] : []),
    `Fallos corregidos en el camino: ${failures.length}`,
    `Archivos:\n${list(changed)}`,
    ...(critical.length > 0 ? [`Lee con calma estos archivos, son de riesgo alto:\n${list(critical)}`] : []),
    pull === null ? `Rama: factory/${ticket.id}` : `Pull request: ${pull}`,
  ].join('\n\n');
}

function lessonText(item: Lesson | undefined, changed: readonly string[]): string {
  const { id, title, explanation, evidence, ticket } = required(item);
  return [
    `${id}: ${title}`,
    explanation,
    `Nació de un fallo de ${ticket}. Lo detecta, y acepta su corrección.`,
    `No molesta en ${evidence?.quietOn ?? 0} trabajo(s) anteriores. Detecta ${evidence?.alsoDetects ?? 0} de ${evidence?.similar ?? 0} fallo(s) de otros tickets.`,
    `Archivos:\n${list(changed)}`,
  ].join('\n\n');
}
