// Tipos 'area' (área con delay / zona persistente) y 'aura' (zona pegada al lanzador).

import type { AreaAbility, AuraAbility, EffectDef, Slot } from '../defs';
import { applyEffects, dealDamage } from '../combat';
import { findHero, newId } from '../entities';
import type { HeroState, World, ZoneState } from '../types';
import type { CastContext } from './common';
import { breaksWallsFor, destroyBoxesInCircle, enemiesInCircle, totalDamage, totalEffects } from './common';

interface ZoneOpts {
  x: number;
  y: number;
  radius: number;
  delay: number;
  duration: number;
  tickInterval: number;
  damage: number;
  tickDamage: number;
  effects: EffectDef[];
  bonusDamagePerTarget: number;
  selfDps: number;
  attachId: number;
  breaksWalls: boolean;
  color: number;
  fx: string;
}

export function spawnZone(world: World, owner: HeroState, slot: Slot, o: ZoneOpts): ZoneState {
  const now = world.time;
  const z: ZoneState = {
    id: newId(world),
    ownerId: owner.id,
    team: owner.team,
    slot,
    x: o.x,
    y: o.y,
    radius: o.radius,
    attachId: o.attachId,
    createdAt: now,
    triggerAt: now + o.delay,
    triggered: false,
    endsAt: now + o.delay + o.duration,
    tickInterval: Math.max(0.05, o.tickInterval),
    nextTickAt: now + o.delay + o.tickInterval,
    damage: o.damage,
    tickDamage: o.tickDamage,
    effects: o.effects,
    bonusDamagePerTarget: o.bonusDamagePerTarget,
    selfDps: o.selfDps,
    breaksWalls: o.breaksWalls,
    color: o.color,
    fx: o.fx,
    dead: false,
  };
  world.zones.push(z);
  if (o.delay <= 0) triggerZone(world, z);
  return z;
}

export function castArea(ctx: CastContext): boolean {
  const def = ctx.def as AreaAbility;
  const { caster } = ctx;
  let x = ctx.tx;
  let y = ctx.ty;
  if (def.placement === 'self') {
    x = caster.x;
    y = caster.y;
  } else if (def.placement === 'front') {
    x = caster.x + ctx.dirX * def.range;
    y = caster.y + ctx.dirY * def.range;
  }
  spawnZone(ctx.world, caster, ctx.slot, {
    x,
    y,
    radius: def.radius,
    delay: def.delay,
    duration: def.duration ?? 0,
    tickInterval: def.tickInterval ?? 0.5,
    damage: totalDamage(ctx),
    tickDamage: def.tickDamage ?? 0,
    effects: totalEffects(ctx),
    bonusDamagePerTarget: def.bonusDamagePerTarget ?? 0,
    selfDps: 0,
    attachId: -1,
    breaksWalls: breaksWallsFor(def, ctx.slot),
    color: def.color,
    fx: def.fx ?? 'blast',
  });
  return true;
}

export function castAura(ctx: CastContext): boolean {
  const def = ctx.def as AuraAbility;
  const { caster } = ctx;
  // Si ya tiene un aura del mismo slot activa, la reemplaza.
  for (const z of ctx.world.zones) {
    if (z.attachId === caster.id && z.slot === ctx.slot) z.dead = true;
  }
  spawnZone(ctx.world, caster, ctx.slot, {
    x: caster.x,
    y: caster.y,
    radius: def.radius,
    delay: 0,
    duration: def.duration,
    tickInterval: def.tickInterval,
    damage: 0,
    tickDamage: def.tickDamage,
    effects: totalEffects(ctx),
    bonusDamagePerTarget: 0,
    selfDps: def.selfDamagePerSecond ?? 0,
    attachId: caster.id,
    breaksWalls: breaksWallsFor(def, ctx.slot),
    color: def.color,
    fx: def.fx ?? 'aura',
  });
  return true;
}

function triggerZone(world: World, z: ZoneState): void {
  z.triggered = true;
  const src = findHero(world, z.ownerId);
  if (z.breaksWalls) destroyBoxesInCircle(world, z.x, z.y, z.radius);
  if (z.damage > 0 || z.effects.length > 0) {
    const targets = enemiesInCircle(world, z.team, z.x, z.y, z.radius);
    const extra = z.bonusDamagePerTarget * Math.max(0, targets.length - 1);
    for (const t of targets) {
      if (z.damage > 0) dealDamage(world, src, t, z.damage + extra, { slot: z.slot });
      if (t.alive) applyEffects(world, src, t, z.effects, z.x, z.y);
    }
  }
  world.events.push({ t: 'zone', x: z.x, y: z.y, radius: z.radius, color: z.color, fx: z.fx, slot: z.slot });
}

function tickZone(world: World, z: ZoneState): void {
  const src = findHero(world, z.ownerId);
  for (const t of enemiesInCircle(world, z.team, z.x, z.y, z.radius)) {
    if (z.tickDamage > 0) dealDamage(world, src, t, z.tickDamage, { slot: z.slot, chargesSuper: false, canCrit: false });
    if (t.alive) applyEffects(world, src, t, z.effects, z.x, z.y);
  }
  if (z.selfDps > 0 && src && src.alive) {
    // El aura daña a su dueño (Rot) pero nunca lo mata.
    const dmg = Math.min(z.selfDps * z.tickInterval, src.hp - 1);
    if (dmg >= 1) dealDamage(world, src, src, dmg, { slot: null, dot: true, chargesSuper: false });
  }
}

export function updateZones(world: World): void {
  const now = world.time;
  for (const z of world.zones) {
    if (z.dead) continue;
    if (z.attachId >= 0) {
      const h = findHero(world, z.attachId);
      if (!h || !h.alive) {
        z.dead = true;
        continue;
      }
      z.x = h.x;
      z.y = h.y;
    }
    if (!z.triggered) {
      if (now + 1e-9 < z.triggerAt) continue;
      triggerZone(world, z);
    }
    if (z.endsAt > z.triggerAt) {
      while (z.nextTickAt <= now + 1e-9 && z.nextTickAt <= z.endsAt + 1e-6) {
        tickZone(world, z);
        z.nextTickAt += z.tickInterval;
      }
    }
    if (now + 1e-9 >= z.endsAt) z.dead = true;
  }
}
