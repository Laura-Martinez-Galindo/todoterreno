import type { Output } from '../src/core/handoffs.ts';

const fact = (url: string) => ({ claim: 'Se trabaja de pie', url, quote: 'Una frase que sí aparece en la página', date: '2026' });
const look = (site: string, software: boolean) => ({ url: `https://${site}.test`, shows: 'Una tabla', take: 'La hora manda', avoid: 'El azul', software });
/** Lo que trae el investigador para el diseñador. */
export const references: Output<'references'> = { facts: [fact('https://caso.test'), fact('https://otro.test/a')], looks: [look('uno', true), look('dos', true), look('tres', false)] };
