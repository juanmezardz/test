// Utilidades para crear y buscar entidades dentro del mundo.

import type { HeroState, TeamId, World } from './types';
import { dist2 } from './math';

export function newId(world: World): number {
  return world.nextId++;
}

export function findHero(world: World, id: number): HeroState | null {
  // Pocas entidades: búsqueda lineal es suficiente y evita índices que mantener.
  for (const h of world.heroes) if (h.id === id) return h;
  return null;
}

export function enemiesOf(world: World, team: TeamId): HeroState[] {
  return world.heroes.filter((h) => h.alive && h.team !== team);
}

export function alliesOf(world: World, team: TeamId): HeroState[] {
  return world.heroes.filter((h) => h.alive && h.team === team);
}

/** Enemigo vivo y visible para `team` más cercano a (x, y) dentro de maxDist (borde a borde). */
export function nearestVisibleEnemy(
  world: World,
  team: TeamId,
  x: number,
  y: number,
  maxDist: number,
): HeroState | null {
  let best: HeroState | null = null;
  let bestD = Infinity;
  for (const h of world.heroes) {
    if (!h.alive || h.team === team || !h.visibleTo[team]) continue;
    const d2 = dist2(x, y, h.x, h.y);
    const reach = maxDist + h.radius;
    if (d2 > reach * reach) continue;
    if (d2 < bestD) {
      bestD = d2;
      best = h;
    }
  }
  return best;
}

/** Compacta un arreglo quitando las entidades marcadas como muertas (en el lugar). */
export function compact<T extends { dead: boolean }>(arr: T[]): void {
  let w = 0;
  for (let r = 0; r < arr.length; r++) {
    const e = arr[r];
    if (!e.dead) arr[w++] = e;
  }
  arr.length = w;
}
