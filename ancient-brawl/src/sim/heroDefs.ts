// Acceso a las definiciones de héroes (los datos viven en src/data/heroes.ts).

import { DUMMY_HERO, HEROES } from '../data/heroes';
import type { HeroDef } from './defs';

const BY_ID = new Map<string, HeroDef>();
for (const h of [...HEROES, DUMMY_HERO]) {
  if (BY_ID.has(h.id)) throw new Error(`Héroe duplicado: ${h.id}`);
  BY_ID.set(h.id, h);
}

export function getHeroDef(id: string): HeroDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Héroe desconocido: ${id}`);
  return def;
}

/** Héroes elegibles en la pantalla de selección. */
export function playableHeroes(): HeroDef[] {
  return HEROES.filter((h) => !h.hidden);
}
