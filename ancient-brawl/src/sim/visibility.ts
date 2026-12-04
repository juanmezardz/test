// Arbustos: un héroe en un arbusto es invisible para el equipo rival salvo
// que un rival esté muy cerca, que haya atacado/recibido daño hace poco o que
// esté canalizando.

import { BUSH_REVEAL_DIST } from './constants';
import { isBushAt } from './grid';
import type { HeroState, TeamId, World } from './types';

function isVisible(world: World, h: HeroState, team: TeamId): boolean {
  if (h.team === team) return true;
  if (!h.alive) return false;
  if (!h.inBush) return true;
  const now = world.time;
  if (now < h.revealedUntil || h.channel) return true;
  const r2 = BUSH_REVEAL_DIST * BUSH_REVEAL_DIST;
  for (const o of world.heroes) {
    if (!o.alive || o.team !== team) continue;
    const dx = o.x - h.x;
    const dy = o.y - h.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

export function updateVisibility(world: World): void {
  for (const h of world.heroes) h.inBush = h.alive && isBushAt(world.map, h.x, h.y);
  for (const h of world.heroes) {
    h.visibleTo[0] = isVisible(world, h, 0);
    h.visibleTo[1] = isVisible(world, h, 1);
  }
}
