import type { Interface } from 'node:readline/promises';
import type { PersonAction, State } from './core/detector.ts';
import { chosenText } from './core/present.ts';
import type { Answer } from './workflow/decide.ts';

/** Pregunta en la terminal. null: la persona lo dejó pendiente. */
export async function askPerson(terminal: Interface, state: State, { kind, id }: PersonAction): Promise<Answer | null> {
  if (kind === 'choose') {
    const reply = (await terminal.question('\nEscribe el número de la opción o tu propia respuesta (Enter para dejarlo pendiente): ')).trim();
    const decision = state.decisions.find((entry) => entry.decision.id === id)?.decision;
    return reply === '' || decision === undefined ? null : { accept: true, choice: chosenText(decision, reply) };
  }
  if (kind === 'choose-screen') {
    const reply = (await terminal.question('\nEscribe el número, solo o con un ajuste, o explica qué cambiar en todas (Enter para dejarlo pendiente): ')).trim();
    return reply === '' ? null : { accept: true, choice: reply };
  }
  return kind === 'plan-note' ? askNote(terminal, id) : askApproval(terminal, id);
}

export async function askApproval(terminal: Interface, id: string): Promise<{ accept: true } | { accept: false; correction: string } | null> {
  const reply = (await terminal.question(`\nEscribe ${id} para aceptar, o explica qué corregir (Enter para dejarlo pendiente): `)).trim();
  if (reply === '') return null;
  return reply.toUpperCase() === id ? { accept: true } : { accept: false, correction: reply };
}

async function askNote(terminal: Interface, id: string): Promise<Answer | null> {
  return noteAnswer(await terminal.question(`\nEscribe ${id} para planearlo, con un ajuste si quieres, o por qué no se hace (Enter para dejarlo pendiente): `), id);
}

export function noteAnswer(reply: string, id: string): Answer | null {
  const clean = reply.trim();
  if (clean === '') return null;
  const [first = ''] = clean.split(/[\s,:]/);
  return first.toUpperCase() === id ? { accept: true, choice: clean.slice(first.length).replace(/^[\s,:]+/, '') } : { accept: false, correction: clean };
}
