/** Un color y qué parte de la imagen ocupa, de 0 a 1. */
interface Shade {
  readonly color: readonly [number, number, number];
  readonly part: number;
}

const NEAR = 30;
const MOST = 7;
const distance = (one: Shade['color'], other: Shade['color']): number => Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]);
const isVivid = ([red, green, blue]: Shade['color']): boolean => Math.max(red, green, blue) - Math.min(red, green, blue) > 70;

/** Cuenta los colores de una imagen y junta los que se ven iguales. `pixels` son grupos de rojo, verde, azul y opacidad. */
function shadesOf(pixels: readonly number[]): Shade[] {
  const bins = new Map<number, [count: number, red: number, green: number, blue: number]>();
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    const [red = 0, green = 0, blue = 0] = pixels.slice(index, index + 3);
    const key = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);
    const [count, ...sums] = bins.get(key) ?? [0, 0, 0, 0];
    bins.set(key, [count + 1, sums[0] + red, sums[1] + green, sums[2] + blue]);
  }
  const total = pixels.length / 4;
  const merged: { color: Shade['color']; part: number }[] = [];
  for (const [count, red, green, blue] of [...bins.values()].sort((a, b) => b[0] - a[0])) {
    const color = [red / count, green / count, blue / count] as const;
    const twin = merged.find((shade) => distance(shade.color, color) < NEAR);
    if (twin === undefined) merged.push({ color, part: count / total });
    else twin.part += count / total;
  }
  return merged.sort((a, b) => b.part - a.part);
}

const hex = (color: Shade['color']): string => `#${color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

/** Los que ocupan espacio y, aunque sean poquitos, los vivos: suelen ser el botón principal. */
export function paletteText(pixels: readonly number[]): string {
  const shades = shadesOf(pixels);
  const broad = shades.filter(({ part }) => part >= 0.02).slice(0, 4);
  const vivid = shades.filter((shade) => !broad.includes(shade) && shade.part >= 0.001 && isVivid(shade.color)).slice(0, MOST - broad.length);
  return [...broad, ...vivid].map(({ color, part }) => `${hex(color)} ${part < 0.01 ? 'menos del 1' : Math.round(part * 100)} %`).join(', ');
}
