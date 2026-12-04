// Tipo 'beam': rayo instantáneo (con delay opcional). 'line' golpea al primer
// enemigo de la línea (o a todos con pierce); 'nearest' al enemigo fijado.

import type { BeamAbility, Slot } from '../defs';
import { findHero, newId } from '../entities';
import { blocksShot, destroyBox, raycast } from '../grid';
import { closestPointOnSegment, segmentIntersect } from '../math';
import type { BeamState, HeroState, World } from '../types';
import { Tile } from '../types';
import type { CastContext } from './common';
import { breaksWallsFor, hitHero, totalDamage, totalEffects } from './common';

const BEAM_FADE = 0.35;

function spawnBeam(world: World, caster: HeroState, slot: Slot, def: BeamAbility, ctx: CastContext): BeamState {
  const now = world.time;
  const target = def.targeting === 'nearest' ? ctx.target : null;
  const b: BeamState = {
    id: newId(world),
    ownerId: caster.id,
    team: caster.team,
    slot,
    x1: caster.x,
    y1: caster.y,
    x2: target ? target.x : caster.x + ctx.dirX * def.range,
    y2: target ? target.y : caster.y + ctx.dirY * def.range,
    width: def.width,
    createdAt: now,
    fireAt: now + def.delay,
    fired: false,
    fadeAt: 0,
    damage: totalDamage(ctx),
    effects: totalEffects(ctx),
    pierce: !!def.pierce,
    targetId: target ? target.id : -1,
    breaksWalls: breaksWallsFor(def, slot),
    color: def.color,
    fx: def.fx ?? 'beam',
    dead: false,
  };
  world.beams.push(b);
  return b;
}

export function castBeam(ctx: CastContext): boolean {
  const def = ctx.def as BeamAbility;
  if (def.targeting === 'nearest' && !ctx.target) return false;
  const b = spawnBeam(ctx.world, ctx.caster, ctx.slot, def, ctx);
  if (def.delay <= 0) fireBeam(ctx.world, b);
  return true;
}

function fireBeam(world: World, b: BeamState): void {
  b.fired = true;
  b.fadeAt = world.time + BEAM_FADE;
  const src = findHero(world, b.ownerId);

  if (b.targetId >= 0) {
    const t = findHero(world, b.targetId);
    if (src && src.alive) {
      b.x1 = src.x;
      b.y1 = src.y;
    }
    if (t && t.alive) {
      b.x2 = t.x;
      b.y2 = t.y;
      hitHero(world, src, t, b.damage, b.effects, b.slot, b.x1, b.y1);
    }
  } else {
    // Recorta el rayo en el primer muro (rompiendo cajas si corresponde).
    const hit = raycast(world.map, b.x1, b.y1, b.x2, b.y2, (tile, tx, ty) => {
      if (tile === Tile.Box && b.breaksWalls) {
        destroyBox(world, tx, ty);
        return false;
      }
      return blocksShot(tile);
    });
    if (hit) {
      b.x2 = hit.x;
      b.y2 = hit.y;
    }
    for (const w of world.walls) {
      if (w.dead) continue;
      const t = segmentIntersect(b.x1, b.y1, b.x2, b.y2, w.ax, w.ay, w.bx, w.by);
      if (t >= 0) {
        b.x2 = b.x1 + (b.x2 - b.x1) * t;
        b.y2 = b.y1 + (b.y2 - b.y1) * t;
      }
    }
    // Enemigos tocados por la línea, ordenados por distancia.
    const hits: { h: HeroState; t: number }[] = [];
    for (const h of world.heroes) {
      if (!h.alive || h.team === b.team) continue;
      const c = closestPointOnSegment(h.x, h.y, b.x1, b.y1, b.x2, b.y2);
      const reach = b.width / 2 + h.radius;
      if ((h.x - c.x) ** 2 + (h.y - c.y) ** 2 <= reach * reach) hits.push({ h, t: c.t });
    }
    hits.sort((a, c) => a.t - c.t);
    const victims = b.pierce ? hits : hits.slice(0, 1);
    for (const v of victims) hitHero(world, src, v.h, b.damage, b.effects, b.slot, b.x1, b.y1);
    if (!b.pierce && victims.length > 0) {
      b.x2 = victims[0].h.x;
      b.y2 = victims[0].h.y;
    }
  }
  world.events.push({ t: 'beam', x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, color: b.color, width: b.width, fx: b.fx });
}

export function updateBeams(world: World): void {
  const now = world.time;
  for (const b of world.beams) {
    if (b.dead) continue;
    if (!b.fired) {
      // Mientras espera, el extremo sigue al objetivo fijado (si lo hay).
      if (b.targetId >= 0) {
        const t = findHero(world, b.targetId);
        if (t && t.alive) {
          b.x2 = t.x;
          b.y2 = t.y;
        }
      }
      if (now + 1e-9 >= b.fireAt) fireBeam(world, b);
    } else if (now >= b.fadeAt) {
      b.dead = true;
    }
  }
}
