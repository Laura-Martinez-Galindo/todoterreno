import type { Decision, Run, Spec, Ticket } from '../core/artifacts.ts';
import type { Lesson } from '../core/lessons.ts';
import type { Config } from '../core/config.ts';
import type { State } from '../core/state.ts';
import type { EvalCase, Improvement, Measured, Signal } from '../core/evals.ts';
import type { Note } from '../core/inbox.ts';
import type { Input, Output, StepName } from '../core/handoffs.ts';
import type { Fact, Proof } from '../core/sources.ts';
import type { Pipeline, Release } from '../core/release.ts';
import type { Style } from '../core/style.ts';
import type { Screens } from '../core/screens.ts';
import type { Look, Restyle } from '../core/looks.ts';
import type { TasteBook } from './tastes.ts';
import type { Browser, Example, OpenApp } from './open-app.ts';
import type { Whole } from '../core/whole.ts';
import type { Architecture } from '../core/qualities.ts';

interface CommandResult {
  readonly ok: boolean;
  readonly output: string;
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
  /** Copia en cwd lo que hizo otro commit, para corregirlo en vez de repetirlo. Se salta lo que alguien más cambió después. */
  resume(cwd: string, commit: string, only?: string): Promise<void>;
  /** Cambia una línea, contada desde 1, sin guardarla en Git. */
  replaceLine(cwd: string, file: string, line: number, text: string): Promise<void>;
  /** Escribe un archivo sin guardarlo en Git. */
  place(cwd: string, file: string, text: string): Promise<void>;
  /** Deshace lo que se cambió en esos archivos desde el último commit. */
  discard(cwd: string, files: readonly string[]): Promise<void>;
  diff(from: string, to: string): Promise<string>;
  contains(cwd: string, files: readonly string[], text: string): Promise<boolean>;
  exists(cwd: string, file: string): Promise<boolean>;
  read(cwd: string, file: string): Promise<string>;
  /** Cómo estaba en el último commit. Vacío si no existía. */
  before(cwd: string, file: string): Promise<string>;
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
  /**
   * `paths`: dónde están las pruebas que corre. Sin ningún archivo ahí no hay nada que correr y se da por bueno:
   * varios lenguajes fallan con una carpeta vacía.
   * `network` solo importa si el proyecto corre aislado: ahí los controles no tienen internet.
   */
  run(command: string, cwd: string, options?: { readonly timeoutMs?: number; readonly network?: boolean; readonly paths?: readonly string[] | undefined }): Promise<CommandResult>;
}

export interface Store extends TasteBook {
  state(config: Config): Promise<State>;
  nextId(kind: 'S' | 'D' | 'T' | 'L' | 'N' | 'P' | 'R'): Promise<string>;
  saveSpec(spec: Spec): Promise<void>;
  saveDecision(decision: Decision): Promise<void>;
  saveTicket(ticket: Ticket): Promise<void>;
  saveRun(run: Run): Promise<void>;
  saveLesson(lesson: Lesson): Promise<void>;
  saveSignal(signal: Signal): Promise<void>;
  saveNote(note: Note): Promise<void>;
  saveStyle(style: Style): Promise<void>;
  /** null: el cambio de estilo ya terminó. */
  saveRestyle(restyle: Restyle | null): Promise<void>;
  savePipeline(pipeline: Pipeline): Promise<void>;
  saveRelease(release: Release): Promise<void>;
  saveWhole(whole: Whole): Promise<void>;
  saveArchitecture(architecture: Architecture): Promise<void>;
  /** La comparación completa y lo que se escogió, para leerla sin la fábrica. */
  saveArchitectureText(text: string): Promise<void>;
  /** Guarda las propuestas y, si cambiaron, sus páginas. */
  saveScreens(screens: Screens, pages?: readonly ScreenPage[]): Promise<void>;
  /** Las páginas que ya vio la persona, para corregirlas. */
  screenPages(screens: Screens): Promise<Pick<ScreenPage, 'file' | 'html'>[]>;
  /** La página que escogió la persona, con su ajuste. null si el ticket no tiene. */
  chosenScreen(id: string): Promise<string | null>;
  approve(item: Spec | Ticket): Promise<void>;
  revoke(id: string): Promise<void>;
  /** La parte de la ficha del proyecto que lee ese paso. */
  charter(step: StepName): Promise<string | null>;
  /** Tecnologías del proyecto con su versión. */
  stack(): Promise<string[]>;
  /** Sitio oficial de cada librería instalada en este computador. Vacío si no hay ninguna. */
  sites(): Promise<string[]>;
  /** DESIGN.md del último commit, o null si no hay. */
  style(): Promise<string | null>;
  skills(names: readonly string[]): Promise<string[]>;
}

/** Busca cada frase en la página que se cita. */
type CheckFacts = (facts: readonly Pick<Fact, 'url' | 'quote'>[]) => Promise<Proof[]>;

/** Abre las propuestas en un navegador vacío y las deja juntas en una página, o dice qué está mal. Las capturas quedan dentro de `folder`. */
export type Preview = (id: string, folder: string, files: readonly string[]) => Promise<Previewed | { readonly problem: string }>;
export interface Previewed {
  readonly pages: readonly ScreenPage[];
  /** Rutas desde `folder`. */
  readonly pictures: readonly string[];
}
export interface ScreenPage {
  readonly file: string;
  readonly html: string;
  readonly look: Look;
}

/** Dice qué está mal en un DESIGN.md, o null y deja una muestra para la persona. */
export type CheckStyle = (markdown: string) => Promise<string | null>;

/** Toma una foto de cada página y la deja en la carpeta. null en las que no abrieron. */
export type Snapshot = (urls: readonly string[], folder: string) => Promise<(string | null)[]>;

interface Checks {
  readonly state: 'none' | 'pending' | 'pass' | 'fail';
  readonly detail: string;
}
/** El repositorio en GitHub. Lo maneja el programa: ningún agente puede escribir en él. */
export interface Remote {
  /** Falla si GitHub tiene cambios que no están aquí: unir encima los perdería. */
  requireCurrent(head: string): Promise<void>;
  push(commit: string): Promise<void>;
  /** Sube el cambio y abre su pull request, o actualiza el que ya existe. Devuelve su dirección. */
  openPull(id: string, commit: string, title: string, body: string): Promise<string>;
  checks(commit: string): Promise<Checks>;
  /** Cambia la versión de cada acción por su commit exacto. Falla si no existe. */
  pin(actions: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
/** Lleva un commit a los usuarios y comprueba que quedó. Devuelve qué salió mal, o null. */
export interface Publisher {
  publish(commit: string): Promise<string | null>;
  rollback(commit: string): Promise<string | null>;
}

export interface Dependencies {
  readonly remote: Remote | null;
  readonly publisher: Publisher | null;
  readonly checkStyle: CheckStyle;
  /** Copia al lado de ese DESIGN.md las letras que nombra, con su licencia. */
  readonly placeFonts: (style: string) => Promise<void>;
  /** Lee un archivo de GitHub Actions. null si está mal escrito. */
  readonly parseWorkflow: (source: string) => unknown;
  readonly config: Config;
  readonly agents: Agents;
  readonly repository: Repository;
  readonly commands: Commands;
  readonly store: Store;
  readonly workspace: () => Promise<Workspace>;
  /** Abre la aplicación de esa carpeta, o dice por qué no abrió. null si el proyecto no tiene. */
  readonly openApp: (cwd: string) => Promise<OpenApp | { readonly problem: string } | null>;
  readonly preview: Preview;
  readonly snapshot: Snapshot;
  readonly example: Example;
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
  contains(name: string, files: readonly string[], text: string): Promise<boolean>;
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
