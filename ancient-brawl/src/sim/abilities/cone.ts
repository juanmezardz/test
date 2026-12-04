// Tipo 'cone': golpe instantáneo en cono frente al lanzador.

import type { ConeAbility } from '../defs';
import { hasLineOfFire } from '../grid';
import { angleDiff } from '../math';
import type { CastContext } from './common';
import { breaksWallsFor, DEG, destroyBoxesInCone, hitHero, totalDamage, totalEffects } from './common';

export function castCone(ctx: CastContext): boolean {
  const def = ctx.def as ConeAbility;
  const { world, caster } = ctx;
  const angle = Math.atan2(ctx.dirY, ctx.dirX);
  const half = (def.angleDeg / 2) * DEG;
  const damage = totalDamage(ctx);
  const effects = totalEffects(ctx);
  for (const h of world.heroes) {
    if (!h.alive || h.team === caster.team) continue;
    const dx = h.x - caster.x;
    const dy = h.y - caster.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d - h.radius > def.range) continue;
    // Tolerancia angular según el tamaño del objetivo.
    const slack = d > 0.01 ? Math.asin(Math.min(1, h.radius / d)) : Math.PI;
    if (Math.abs(angleDiff(angle, Math.atan2(dy, dx))) > half + slack) continue;
    if (!hasLineOfFire(world.map, caster.x, caster.y, h.x, h.y)) continue;
    hitHero(world, caster, h, damage, effects, ctx.slot, caster.x, caster.y);
  }
  if (breaksWallsFor(def, ctx.slot)) destroyBoxesInCone(world, caster.x, caster.y, angle, half, def.range);
  return true;
}
