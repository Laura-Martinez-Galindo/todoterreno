import { z } from 'zod';
import { text } from './fields.ts';
import { evidenceSchema } from './sources.ts';

/** Letras que trae el motor, todas de licencia libre (OFL). Un dibujo no puede llamar a internet, y con la letra del computador todo se parece. */
const FONTS: Readonly<Record<string, string>> = {
  'IBM Plex Sans': 'técnica y precisa, cifras muy claras: instrumentos, laboratorio, ingeniería',
  'Public Sans': 'neutra y formal: trámites, instituciones, tablas largas',
  Archivo: 'firme y compacta: logística, producción, listas densas',
  'Red Hat Text': 'redonda y serena: herramientas de todo el día',
  'Hanken Grotesk': 'limpia y cálida: servicios, equipos pequeños',
  Figtree: 'amable y simple: citas, salud, gente con poca práctica',
  Commissioner: 'humana, con trazo de pluma: oficios, atención',
  'Atkinson Hyperlegible Next': 'hecha para leer con baja visión: letra pequeña, personas mayores. Su cero lleva una raya: confunde en precios',
  'Schibsted Grotesk': 'de periódico, con carácter: avisos, contenido',
  'Bricolage Grotesque': 'irregular y con personalidad: marcas, títulos; cansa en tablas',
  'Source Serif 4': 'con remates, sobria: documentos, lectura larga',
  Newsreader: 'con remates, editorial: revistas, historias',
};

/** Al lado de DESIGN.md. El programa las copia: un agente no puede descargar nada. */
export const FONT_FOLDER = 'fuentes';
/** Las que nombra un dibujo o un DESIGN.md. */
export const fontsIn = (content: string): string[] => Object.keys(FONTS).filter((name) => content.includes(name));
export const fontFile = (name: string): string => `${name.toLowerCase().replaceAll(' ', '-')}.woff2`;
export const fontList = (): string[] => Object.entries(FONTS).map(([name, about]) => `${name}: ${about}`);

/** Lo que una persona vería en la pantalla abierta, medido por el programa. */
export interface Look {
  /** La letra con la que está escrito casi todo. */
  readonly font: string;
  readonly ground: string;
  /** Colores vivos de botones, fondos y bordes. */
  readonly vivid: readonly string[];
  readonly sizes: number;
  readonly smallest: number;
  /** Cajas redondeadas con borde o sombra. */
  readonly cards: number;
  /** Cajas con una raya de color en un solo lado. */
  readonly stripes: number;
  readonly capitals: number;
  /** Textos que no se distinguen bien de su fondo. */
  readonly faint: readonly string[];
  /** Textos que su caja corta. */
  readonly clipped: readonly string[];
  /** Cajas dentro de cajas. */
  readonly nested: number;
  /** Iconos dentro de un cuadrito, encima de un título. */
  readonly tiles: number;
  /** Párrafos con renglones demasiado largos. */
  readonly longLines: number;
}

type Rgb = readonly [red: number, green: number, blue: number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as unknown as Rgb;
const isCream = ([red, green, blue]: Rgb): boolean => red > 238 && red >= green && green > blue && red - blue >= 8 && red - blue <= 45;
const isPurple = ([red, green, blue]: Rgb): boolean => blue > 150 && red > 70 && blue - green > 70 && red > green - 12;
const isTerracotta = ([red, green, blue]: Rgb): boolean => red > 150 && red < 225 && red - green > 60 && green > blue && red - blue > 80;
const far = (one: Rgb, other: Rgb): number => Math.max(...one.map((value, index) => Math.abs(value - (other[index] ?? 0))));

const MAX_SIZES = 6;
const MAX_CARDS = 6;
const MIN_LETTER = 12;
const MAX_LINE = 95;

/** Lo que está mal en cualquier estilo: no se puede leer. */
export const lookFaults = ({ faint, clipped, smallest }: Look): string[] => [
  ...(faint.length > 0 ? [`no se lee bien sobre su fondo: ${faint.slice(0, 4).join(', ')}`] : []),
  ...(clipped.length > 0 ? [`texto cortado: ${clipped.slice(0, 4).join(', ')}`] : []),
  ...(smallest < MIN_LETTER ? [`hay letra de ${smallest} píxeles; la mínima es ${MIN_LETTER}`] : []),
];

/** Costumbres de pantalla hecha sin decidir. Cada una puede ser a propósito: sirven para avisar o devolver un dibujo una vez, nunca para bloquear. */
export const lookHabits = ({ sizes, cards, nested, stripes, tiles, capitals, longLines }: Look): string[] => {
  const signs: readonly (readonly [boolean, string])[] = [
    [sizes > MAX_SIZES, `usa ${sizes} tamaños de letra y ninguno manda; deja tres o cuatro`],
    [cards > MAX_CARDS, `${cards} cajas redondeadas iguales; agrupa con espacio, alineación o una tabla`],
    [nested > 0, `${nested} cajas dentro de otras cajas`],
    [stripes > 0, 'rayas de color a un lado de las cajas'],
    [tiles > 1, `${tiles} iconos en cuadrito encima de un título`],
    [capitals > 2, `${capitals} etiquetas en mayúsculas`],
    [longLines > 0, `${longLines} párrafos con renglones de más de ${MAX_LINE} letras`],
  ];
  return signs.filter(([found]) => found).map(([, sign]) => sign);
};

/** Lo que sale cuando nadie escogió el estilo. */
export function defaultSigns({ font, ground, vivid }: Look): string[] {
  const colors = vivid.map(rgb);
  return [
    ...(font in FONTS ? [] : [`está escrita con ${font === '' ? 'la letra del navegador' : font}, no con una de \`fonts\``]),
    ...(colors.some(isPurple) ? ['el morado o índigo que sale por defecto'] : []),
    ...(isCream(rgb(ground)) && colors.some(isTerracotta) ? ['fondo crema con terracota, la combinación más repetida'] : []),
  ];
}

/** Cuando se escoge el estilo, tres propuestas con la misma letra y el mismo fondo son una sola. */
export function sameLook(looks: readonly (Look & { readonly name: string })[]): string | null {
  for (const [index, one] of looks.entries()) {
    const twin = looks.slice(index + 1).find((other) => other.font === one.font && far(rgb(other.ground), rgb(one.ground)) < 16);
    if (twin !== undefined) return `${one.name} y ${twin.name} tienen la misma letra y casi el mismo fondo: no son dos estilos para escoger`;
  }
  return null;
}

/** Lo que ve alguien que no hizo las pantallas y solo mira las imágenes. */
export const critiqueSchema = z.strictObject({
  problems: z
    .array(
      z.strictObject({
        file: z.enum(['1.html', '2.html', '3.html']),
        /** Dónde está y qué se ve mal, tal como aparece en la imagen. */
        sees: text(300),
        change: text(300),
        /** `grave`: confunde, no se lee o parece de cualquier otra aplicación. */
        weight: z.enum(['grave', 'menor']),
      }),
    )
    .max(12),
});
type Critique = z.infer<typeof critiqueSchema>;

/** Solo por detalles no vale la pena pagar otra vuelta. */
export const critiqueText = ({ problems }: Critique): string | null =>
  problems.some(({ weight }) => weight === 'grave') ? problems.map(({ file, sees, change, weight }) => `- ${file} (${weight}): ${sees} Cambio: ${change}`).join('\n') : null;

/** La persona pidió otro estilo. Se borra cuando aprueba el nuevo. */
export const restyleSchema = z.strictObject({
  reason: text(2000),
  /** Colores medidos en la captura que mandó como ejemplo. */
  example: z.string().optional(),
});
export type Restyle = z.infer<typeof restyleSchema>;

export const exampleText = (path: string, colors: string): string =>
  `${path}: captura que mandó la persona de algo que le gusta. Colores medidos y cuánto ocupan: ${colors}. La opción 1 toma de ahí los colores, el tipo de letra, los espacios y las esquinas, con el trabajo de este negocio. Las otras dos toman solo su carácter. No copies su logo, sus textos ni sus imágenes.`;

/** Si ya no queda ninguna pantalla por construir, cambiar el estilo es un trabajo nuevo. */
export const restyleRequest = (reason: string): string =>
  `Cambiar el estilo visual de las pantallas que ya existen (colores, letras, espacios y componentes), sin cambiar lo que hacen. Lo que no gustó: ${reason}\n\nEl primer ticket propone la pantalla principal con el estilo nuevo, así que lleva \`newScreen\`. Los demás lo aplican al resto.`;

const inspirationSchema = z.strictObject({
  url: z.string().startsWith('https://').max(500),
  shows: text(200),
  take: text(200),
  avoid: text(200),
  software: z.boolean(),
});
export const inspirationsSchema = z.array(inspirationSchema);
export const referencesSchema = z.strictObject({
  facts: z.array(evidenceSchema).min(2).max(6),
  looks: inspirationsSchema.min(3).max(4).refine((looks) => looks.some(({ software }) => !software), 'al menos una referencia no es software'),
});
