// Tipo 'wall': pared temporal en línea (Fissure). Bloquea movimiento y
// proyectiles de ambos equipos; daña a los enemigos que toca al aparecer.

import type { WallAbility } from '../defs';
import { newId } from '../entities';
import { distToSegment } from '../math';
import { resolveCollisions } from '../physics';
import type { World, WallState } from '../types';
import type { CastContext } from './common';
import { hitHero, totalDamage, totalEffects } from './common';

export function castWall(ctx: CastContext): boolean {
  const def = ctx.def as WallAbility;
  const { world, caster, dirX, dirY } = ctx;
  const off = def.offset ?? 0.8;
  const ax = caster.x + dirX * off;
  const ay = caster.y + dirY * off;
  // Recorta el largo para que no salga del mapa.
  let length = def.length;
  const W = world.map.width;
  const H = world.map.height;
  const limit = (p: number, d: number, max: number) => (d > 1e-6 ? (max - 0.2 - p) / d : d < -1e-6 ? (0.2 - p) / d : Infinity);
  length = Math.max(0.5, Math.min(length, limit(ax, dirX, W), limit(ay, dirY, H)));
  const wall: WallState = {
    id: newId(world),
    ownerId: caster.id,
    team: caster.team,
    ax,
    ay,
    bx: ax + dirX * length,
    by: ay + dirY * length,
    halfWidth: def.thickness / 2,
    createdAt: world.time,
    endsAt: world.time + def.duration,
    color: def.color,
    dead: false,
  };
  const damage = totalDamage(ctx);
  const effects = totalEffects(ctx);
  for (const h of world.heroes) {
    if (!h.alive) continue;
    const d = distToSegment(h.x, h.y, wall.ax, wall.ay, wall.bx, wall.by);
    if (d >= wall.halfWidth + h.radius) continue;
    if (h.team !== caster.team) hitHero(world, caster, h, damage, effects, ctx.slot, h.x - dirY, h.y + dirX);
  }
  world.walls.push(wall);
  // Quien quedó encima de la grieta es empujado a un costado.
  for (const h of world.heroes) {
    if (h.alive && distToSegment(h.x, h.y, wall.ax, wall.ay, wall.bx, wall.by) < wall.halfWidth + h.radius) {
      resolveCollisions(world, h);
    }
  }
  world.events.push({ t: 'wallUp', ax: wall.ax, ay: wall.ay, bx: wall.bx, by: wall.by, color: wall.color });
  return true;
}

export function updateWalls(world: World): void {
  for (const w of world.walls) if (!w.dead && world.time >= w.endsAt) w.dead = true;
}
