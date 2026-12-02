/**
 * Cartas por nombre con caché y peticiones agrupadas (Scryfall /cards/collection, 75 por vez).
 * Lo usan las vistas previas, las sugerencias, los combos y la IA.
 */
import * as sf from './scryfall.js';

const byName = new Map();
const key = (n) => String(n || '').split(' // ')[0].trim().toLowerCase();
let pending = new Map(); // clave → [resolve]
let timer = null;

export const cachedCard = (name) => byName.get(key(name)) || null;

export function rememberCards(cards) {
  for (const c of cards || []) {
    if (!c?.name) continue;
    byName.set(key(c.name), c);
    byName.set(c.name.toLowerCase(), c);
  }
}

/** Cartas completas a partir de sus nombres (en el mismo orden; las que no existen se omiten). */
export async function cardsByName(names) {
  const missing = [...new Set(names.map(key).filter((k) => k && !byName.has(k)))];
  for (let i = 0; i < missing.length; i += 75) {
    try {
      const { found } = await sf.collection(missing.slice(i, i + 75).map((name) => ({ name })));
      rememberCards(found);
    } catch {
      /* sin conexión: se devuelve lo que haya */
    }
  }
  return names.map((n) => byName.get(key(n))).filter(Boolean);
}

/** Una carta por nombre; las peticiones de varias cartas seguidas se agrupan en una. */
export function cardByName(name) {
  const k = key(name);
  if (byName.has(k)) return Promise.resolve(byName.get(k));
  return new Promise((resolve) => {
    if (!pending.has(k)) pending.set(k, []);
    pending.get(k).push(resolve);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const batch = pending;
      pending = new Map();
      await cardsByName([...batch.keys()]);
      for (const [kk, list] of batch) for (const r of list) r(byName.get(kk) || null);
    }, 40);
  });
}

/** URL de la imagen de una carta (cara frontal si es de dos caras). */
export const cardImage = (card, size = 'normal') => card?.image?.[size] || card?.faces?.[0]?.image?.[size] || '';
