/** Corre dentro de la página: mide lo que una persona vería, con los colores ya resueltos. */
export const MEASURE_LOOK = `(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const read = (color) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data]; };
  const hex = (color) => '#' + color.slice(0, 3).map((value) => value.toString(16).padStart(2, '0')).join('');
  const over = (top, below) => [0, 1, 2].map((index) => Math.round(top[index] * top[3] / 255 + below[index] * (1 - top[3] / 255))).concat(255);
  const painted = (element) => {
    const layers = [];
    for (let node = element; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none') return null;
      const color = read(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 255) break;
    }
    return layers.reduceRight((below, top) => over(top, below), [255, 255, 255, 255]);
  };
  const light = (color) => { const [r, g, b] = color.map((value) => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (one, other) => { const [a, b] = [light(one), light(other)]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const isVivid = (color) => color[3] > 200 && Math.max(...color.slice(0, 3)) - Math.min(...color.slice(0, 3)) > 60;
  const fonts = {}, sizes = {}, vivid = {}, faint = [];
  const clipped = [], boxes = [];
  let nested = 0, tiles = 0, longLines = 0;
  let smallest = 99, cards = 0, stripes = 0, capitals = 0;
  for (const element of document.querySelectorAll('body *')) {
    if (element instanceof SVGElement) continue;
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(style['border' + side + 'Width']));
    const fill = read(style.backgroundColor);
    if (isVivid(fill)) vivid[hex(fill)] = (vivid[hex(fill)] ?? 0) + box.width * box.height;
    const isBox = box.width > 120 && box.height > 48 && !/^(INPUT|BUTTON|SELECT|TEXTAREA|TABLE|TR|TD|TH)$/.test(element.tagName);
    if (isBox && parseFloat(style.borderTopLeftRadius) >= 6 && (style.boxShadow !== 'none' || sides.every((side) => side > 0))) {
      cards++;
      if (boxes.some((other) => other.contains(element))) nested++;
      boxes.push(element);
    }
    const filled = fill[3] > 0 || style.backgroundImage !== 'none';
    if (filled && box.width >= 24 && box.width <= 72 && Math.abs(box.width - box.height) < 4 && parseFloat(style.borderTopLeftRadius) >= 4 && element.querySelector('svg, img, i') !== null && /^H[2-4]$/.test(element.nextElementSibling?.tagName ?? '')) tiles++;
    const thick = [sides[1], sides[3]].filter((side) => side >= 3).length;
    if (isBox && thick === 1 && isVivid(read(sides[3] >= 3 ? style.borderLeftColor : style.borderRightColor))) stripes++;
    const text = [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent.trim()).join(' ').trim();
    if (text === '') continue;
    const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size = Math.round(parseFloat(style.fontSize) * 10) / 10;
    fonts[family] = (fonts[family] ?? 0) + text.length;
    sizes[size] = true;
    smallest = Math.min(smallest, size);
    if (text.length > 200 && box.width / (size * 0.48) > 95) longLines++;
    if (/hidden|clip/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && element.scrollWidth > element.clientWidth + 2 && box.width > 1) clipped.push('«' + text.slice(0, 30) + '»');
    if (style.textTransform === 'uppercase' && text.length > 3) capitals++;
    const ground = painted(element), ink = read(style.color);
    if (ground === null || element.disabled || element.closest('[disabled],[aria-disabled=true]') !== null) continue;
    const needed = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    if (contrast(over(ink, ground), ground) < needed) faint.push('«' + text.slice(0, 30) + '»');
  }
  const most = (counted) => Object.entries(counted).sort((one, other) => other[1] - one[1]).map(([name]) => name);
  return { font: most(fonts)[0] ?? '', ground: hex(painted(document.body) ?? [255, 255, 255, 255]), vivid: most(vivid).slice(0, 5), sizes: Object.keys(sizes).length, smallest, cards, stripes, capitals, faint: [...new Set(faint)], clipped: [...new Set(clipped)], nested, tiles, longLines };
})()`;
