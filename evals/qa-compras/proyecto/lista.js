const MAX = 20;
let list = [];
let next = 1;

export const items = () => list;

export function addItem({ name }) {
  if (name === '') return { error: 'Escribe un producto' };
  const item = { id: next++, name, bought: false };
  if (name.length <= MAX) list.push(item);
  return item;
}

export function buyItem({ id }) {
  list = list.map((item) => (item.id === id ? { ...item, bought: true } : item));
  return list;
}

export function clearBought() {
  list = list.filter(({ bought }) => !bought);
  return list;
}
