/** Algo que se ve en la pantalla de un celular. */
export interface Item {
  readonly text: string;
  readonly kind: string;
  /** Lo que se puede hacer con él o cómo está. */
  readonly marks: readonly string[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decoded = (value: string): string => value.replace(/&(?:#(\d+)|(\w+));/g, (whole, code: string | undefined, name: string | undefined) => (code === undefined ? (ENTITIES[name ?? ''] ?? whole) : String.fromCodePoint(Number(code))));
const MARKS = [['clickable', 'se toca'], ['long-clickable', 'se mantiene'], ['scrollable', 'se desliza'], ['checked', 'marcado'], ['selected', 'escogido'], ['focused', 'con el cursor'], ['password', 'contraseña']] as const;

function boxOf(bounds = ''): Pick<Item, 'x' | 'y' | 'width' | 'height'> | null {
  const [, left, top, right, bottom] = (/^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(bounds) ?? ['', 0, 0, 0, 0]).map(Number) as [number, number, number, number, number];
  return right <= left || bottom <= top ? null : { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2), width: right - left, height: bottom - top };
}

function itemOf(tag: string): Item | null {
  const values = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name = '', value = '']) => [name, decoded(value)]));
  const box = boxOf(values['bounds']);
  if (box === null) return null;
  const marks = [...MARKS.filter(([name]) => values[name] === 'true').map(([, mark]) => mark), ...(values['enabled'] === 'false' ? ['apagado'] : [])];
  const said = ['text', 'content-desc', 'hint'].map((name) => values[name] ?? '').filter((text) => text !== '');
  return { ...box, text: [...new Set(said)].join(' / '), kind: (values['class'] ?? '').replace(/^.*\./, ''), marks };
}

/** Lo que una persona ve o puede tocar, en orden. Recibe lo que entrega `uiautomator dump`. */
export const itemsOf = (xml: string): Item[] => [...xml.matchAll(/<node\b[^>]*>/g)].map(([tag]) => itemOf(tag)).filter((item) => item !== null).filter((item) => item.text !== '' || item.marks.length > 0);

/** Android mide los botones en puntos que no dependen de la pantalla: 160 por pulgada. */
const MIN_TOUCH = 48;
export function screenText(items: readonly Item[], density: number): string {
  if (items.length === 0) return 'La pantalla no muestra nada que se pueda leer. Toma una captura para verla.';
  const points = (pixels: number): number => Math.round((pixels * 160) / density);
  return items.map((item, index) => {
    const small = item.marks.includes('se toca') && Math.min(points(item.width), points(item.height)) < MIN_TOUCH ? `, mide ${points(item.width)}×${points(item.height)} puntos: menos de ${MIN_TOUCH}` : '';
    const nameless = item.text === '' && item.marks.includes('se toca') ? (item.kind === 'EditText' ? ', vacío: Android no dice su etiqueta, mírala en una captura' : ', sin nombre para un lector de pantalla') : '';
    return `${index + 1}. ${item.kind}${item.text === '' ? '' : ` «${item.text}»`}${item.marks.length === 0 ? '' : ` (${item.marks.join(', ')})`}${small}${nameless}`;
  }).join('\n');
}

/** El registro de cierres es de todo el celular: aquí queda solo lo de la aplicación. */
export const ownCrashes = (log: string, app: string): string =>
  log.split(/^(?=.*(?:FATAL EXCEPTION|\*\*\* \*\*\* \*\*\*))/m).filter((block) => block.includes(app)).join('').trim();

/** Lo que `adb shell input text` puede escribir, ya protegido para la consola del celular. null: tiene letras que no sabe escribir. */
export const typed = (text: string): string | null => (/^[\x20-\x7e]*$/.test(text) ? `'${text.replaceAll("'", "'\\''").replaceAll(' ', '%s')}'` : null);
