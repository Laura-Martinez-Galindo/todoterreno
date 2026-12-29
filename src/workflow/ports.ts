import type { Decision, Lesson, Run, Spec, Ticket } from '../core/artifacts.ts';
import type { Config } from '../core/config.ts';
import type { State } from '../core/detector.ts';
import type { EvalCase, Improvement, Measured, Signal } from '../core/evals.ts';
import type { Note } from '../core/inbox.ts';
import type { Input, Output, StepName } from '../core/handoffs.ts';
import type { Fact, Proof } from '../core/sources.ts';
import type { Screens } from '../core/screens.ts';

interface CommandResult {
  readonly ok: boolean;
  readonly output: string;
}

/** Navegador aparte, sin las sesiones de la persona, que solo abre la aplicación. */
export interface Browser {
  readonly configFile: string;
  readonly tools: readonly string[];
}
export interface OpenApp {
  readonly url: string;
  readonly browser: Browser;
  /** Navegador y peticiones directas, para el equipo rojo. */
  readonly attacker: Browser;
  /** Capturas y peticiones guardadas que de verdad existen. */
  screenshots(): Promise<string[]>;
  /** Guarda las capturas para la persona y devuelve la carpeta. */
  keep(name: string, files: readonly string[]): Promise<void>;
  close(): Promise<void>;
}

export interface Agents {
  /**
   * Valida la entrada y la entrega de cada paso. `reject` agrega comprobaciones que un esquema no puede expresar:
   * devuelve el motivo o null.
   */
  ask<S extends StepName>(step: S, input: Input<S>, cwd: string, reject?: (output: Output<S>) => string | null | Promise<string | null>, browser?: Browser): Promise<Output<S>>;
  spentUsd(): number;
}

export interface Workspace {
  /** Copia aislada del repositorio en el commit indicado. */
  open(commit: string): Promise<string>;
  /** Carpeta vacía, sin el código del proyecto. */
  empty(): Promise<string>;
  changed(cwd: string): Promise<string[]>;
  commit(cwd: string, message: string): Promise<string>;
  /** Deja en cwd la unión de los commits. Falla si dos cambiaron lo mismo. */
  combine(cwd: string, first: string, ...others: readonly string[]): Promise<string>;
  /** Copia en cwd los archivos indicados de otro commit. */
  bring(cwd: string, commit: string, files: readonly string[]): Promise<void>;
  /** Cambia una línea, contada desde 1, sin guardarla en Git. */
  replaceLine(cwd: string, file: string, line: number, text: string): Promise<void>;
  /** Escribe un archivo sin guardarlo en Git. */
  place(cwd: string, file: string, text: string): Promise<void>;
  /** Deshace lo que se cambió en esos archivos desde el último commit. */
  discard(cwd: string, files: readonly string[]): Promise<void>;
  diff(from: string, to: string): Promise<string>;
  contains(cwd: string, files: readonly string[], text: string): Promise<boolean>;
  exists(cwd: string, file: string): Promise<boolean>;
  close(): Promise<void>;
}

/** Referencias que sobreviven a la limpieza de Git. */
export interface Repository {
  head(): Promise<string>;
  keep(name: string, commit: string): Promise<void>;
  publish(id: string, commit: string): Promise<void>;
  changedBetween(from: string, to: string): Promise<string[]>;
  /** Avanza la rama actual hasta un commit que ya la contiene. */
  advance(commit: string): Promise<void>;
}

export interface Commands {
  run(command: string, cwd: string, timeoutMs?: number): Promise<CommandResult>;
}

export interface Store {
  state(config: Config): Promise<State>;
  nextId(kind: 'S' | 'D' | 'T' | 'L' | 'N' | 'P'): Promise<string>;
  saveSpec(spec: Spec): Promise<void>;
  saveDecision(decision: Decision): Promise<void>;
  saveTicket(ticket: Ticket): Promise<void>;
  saveRun(run: Run): Promise<void>;
  saveLesson(lesson: Lesson): Promise<void>;
  saveSignal(signal: Signal): Promise<void>;
  saveNote(note: Note): Promise<void>;
  /** Guarda las propuestas y, si cambiaron, sus páginas. */
  saveScreens(screens: Screens, pages?: readonly ScreenPage[]): Promise<void>;
  /** La página que escogió la persona, con su ajuste. null si el ticket no tiene. */
  chosenScreen(id: string): Promise<string | null>;
  approve(item: Spec | Ticket): Promise<void>;
  revoke(id: string): Promise<void>;
  charter(): Promise<string | null>;
  skills(names: readonly string[]): Promise<string[]>;
}

/** Busca cada frase en la página que se cita. */
type CheckFacts = (facts: readonly Fact[]) => Promise<Proof[]>;

/** Abre las propuestas en un navegador vacío y las deja juntas en una página, o dice qué está mal. */
export type Preview = (id: string, folder: string, files: readonly string[]) => Promise<{ readonly pages: readonly ScreenPage[] } | { readonly problem: string }>;
export interface ScreenPage {
  readonly file: string;
  readonly html: string;
}

export interface Dependencies {
  readonly config: Config;
  readonly agents: Agents;
  readonly repository: Repository;
  readonly commands: Commands;
  readonly store: Store;
  readonly workspace: () => Promise<Workspace>;
  /** Abre la aplicación de esa carpeta, o dice por qué no abrió. null si el proyecto no tiene. */
  readonly openApp: (cwd: string) => Promise<OpenApp | { readonly problem: string } | null>;
  readonly preview: Preview;
  readonly checkFacts: CheckFacts;
  readonly log: (message: string) => void;
}

/** Donde se miden las instrucciones de los agentes. Pertenece a la fábrica, no a un proyecto. */
export interface Lab {
  openApp(app: { readonly start: string; readonly url: string }, cwd: string): Promise<OpenApp | { readonly problem: string }>;
  cases(step: Measured): Promise<EvalCase[]>;
  /** Archivos de instrucciones del paso, con su texto. */
  instructions(step: Measured): Promise<Map<string, string>>;
  /** Agentes que leen `changes` en lugar de los archivos guardados. */
  agents(changes?: ReadonlyMap<string, string>): Agents;
  /** Copia nueva del proyecto inventado de un caso. Sin nombre, una carpeta vacía. */
  inProject<T>(name: string | null, work: (cwd: string) => Promise<T>): Promise<T>;
  /** Corre un comando en una copia de `cwd` por cada versión del caso. Dice cuáles pasaron. */
  tryVersions(name: string, cwd: string, command: string): Promise<Record<string, 'pasa' | 'falla'>>;
  readonly checkFacts: CheckFacts;
  /** Archivos del proyecto de un caso. */
  files(name: string): Promise<string[]>;
  /** Archivos que cambiaron frente al proyecto original del caso. */
  changed(name: string, cwd: string): Promise<string[]>;
  /** Corre cada comando en una copia de `cwd` que además tiene las pruebas ocultas del caso. */
  tryHidden(name: string, cwd: string, runs: Readonly<Record<string, string>>): Promise<Record<string, 'pasa' | 'falla'>>;
  /** Texto de skills del motor, sin sus fuentes. */
  skills(names: readonly string[]): Promise<string[]>;
  addCase(item: EvalCase, files: readonly { readonly path: string; readonly content: string }[]): Promise<void>;
  removeCase(name: string): Promise<void>;
  improvements(): Promise<Improvement[]>;
  saveImprovement(improvement: Improvement): Promise<void>;
  writeInstructions(files: ReadonlyMap<string, string>): Promise<void>;
}
