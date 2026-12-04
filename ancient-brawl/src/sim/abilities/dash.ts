// Tipo 'dash': salto a un punto (golpea al aterrizar) o cadena de golpes
// saltando entre enemigos cercanos (Omnislash), invulnerable mientras dura.

import type { DashAbility, Slot } from '../defs';
import { applyEffects, dealDamage } from '../combat';
import { findHero } from '../entities';
import { isFreeSpot } from '../physics';
import { pick, rand } from '../rng';
import type { HeroState, World } from '../types';
import type { CastContext } from './common';
import { enemiesInCircle } from './common';

export function castDash(ctx: CastContext): boolean {
  const def = ctx.def as DashAbility;
  const { world, caster } = ctx;
  const now = world.time;
  if (def.chain) {
    if (!ctx.target) return false;
    caster.chain = {
      def,
      slot: ctx.slot,
      hitsLeft: def.chain.hits,
      nextHitAt: now,
      lastTargetId: -1,
      nextTargetId: ctx.target.id,
    };
    return true;
  }
  const speed = def.speed ?? 16;
  const dist = Math.max(0.5, ctx.dist);
  caster.forced = {
    kind: 'leap',
    dirX: ctx.dirX,
    dirY: ctx.dirY,
    speed,
    remaining: dist,
    towardId: -1,
    until: now + dist / speed + 0.5,
    leap: def,
    slot: ctx.slot,
  };
  return true;
}

/** Llamado al terminar un salto simple: golpea alrededor del punto de aterrizaje. */
export function onLeapLanded(world: World, h: HeroState, def: DashAbility, slot: Slot): void {
  const r = def.landRadius ?? 1;
  for (const t of enemiesInCircle(world, h.team, h.x, h.y, r)) {
    if (def.damage) dealDamage(world, h, t, def.damage, { slot });
    if (t.alive) applyEffects(world, h, t, def.effects, h.x, h.y);
  }
  world.events.push({ t: 'zone', x: h.x, y: h.y, radius: r, color: def.color, fx: def.fx ?? 'leap', slot });
}

/** Lugar libre junto al objetivo (prueba varios ángulos). */
function spotNextTo(world: World, h: HeroState, t: HeroState): { x: number; y: number } {
  const d = t.radius + h.radius + 0.05;
  const base = rand(world.rng) * Math.PI * 2;
  for (let i = 0; i < 12; i++) {
    const a = base + (i * Math.PI * 2) / 12;
    const x = t.x + Math.cos(a) * d;
    const y = t.y + Math.sin(a) * d;
    if (isFreeSpot(world, x, y, h.radius)) return { x, y };
  }
  return { x: t.x, y: t.y };
}

function endChain(world: World, h: HeroState): void {
  h.chain = null;
  world.events.push({ t: 'channel', id: h.id, state: 'end' });
}

export function updateChains(world: World): void {
  const now = world.time;
  for (const h of world.heroes) {
    const c = h.chain;
    if (!c || !h.alive) continue;
    if (now + 1e-9 < c.nextHitAt) continue;
    const chain = c.def.chain!;

    let target = c.nextTargetId >= 0 ? findHero(world, c.nextTargetId) : null;
    c.nextTargetId = -1;
    if (!target || !target.alive) {
      const candidates = enemiesInCircle(world, h.team, h.x, h.y, chain.bounceRadius).filter((e) => e.visibleTo[h.team]);
      const fresh = candidates.filter((e) => e.id !== c.lastTargetId);
      const pool = fresh.length > 0 ? fresh : candidates;
      target = pool.length > 0 ? pick(world.rng, pool) : null;
    }
    if (!target) {
      endChain(world, h);
      continue;
    }

    const fromX = h.x;
    const fromY = h.y;
    const spot = spotNextTo(world, h, target);
    h.x = spot.x;
    h.y = spot.y;
    h.prevX = spot.x;
    h.prevY = spot.y;
    h.facing = Math.atan2(target.y - h.y, target.x - h.x);
    world.events.push({ t: 'blink', id: h.id, x1: fromX, y1: fromY, x2: h.x, y2: h.y });
    if (c.def.damage) dealDamage(world, h, target, c.def.damage, { slot: c.slot });
    if (target.alive) applyEffects(world, h, target, c.def.effects, h.x, h.y);
    world.events.push({
      t: 'cast',
      id: h.id,
      slot: c.slot,
      kind: 'cone',
      x: h.x,
      y: h.y,
      angle: h.facing,
      range: 1.3,
      halfAngle: 0.7,
      color: c.def.color,
      fx: c.def.fx ?? 'slash',
      name: c.def.name,
    });

    c.lastTargetId = target.id;
    c.hitsLeft--;
    if (c.hitsLeft <= 0) endChain(world, h);
    else c.nextHitAt = now + chain.interval;
  }
}
