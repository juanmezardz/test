// Tipo 'channel': el lanzador queda quieto un tiempo (un stun lo cancela).
// Puede lanzar sub-habilidades periódicas en puntos aleatorios a su alrededor
// (Freezing Field) y/o una al terminar contra un objetivo fijado (Assassinate).

import type { ChannelAbility } from '../defs';
import { findHero } from '../entities';
import { rand } from '../rng';
import type { HeroState, World } from '../types';
import { executeAbility } from './cast';
import type { AimResult, CastContext } from './common';

export function castChannel(ctx: CastContext): boolean {
  const def = ctx.def as ChannelAbility;
  const { world, caster } = ctx;
  if (def.lockTarget && !ctx.target) return false;
  const now = world.time;
  caster.channel = {
    slot: ctx.slot,
    def,
    startedAt: now,
    endsAt: now + def.duration,
    nextTickAt: now + (def.interval ?? def.duration),
    targetId: ctx.target ? ctx.target.id : -1,
    dirX: ctx.dirX,
    dirY: ctx.dirY,
  };
  world.events.push({ t: 'channel', id: caster.id, state: 'start' });
  return true;
}

function aimFrom(h: HeroState, dirX: number, dirY: number, target: HeroState | null): AimResult {
  if (target) {
    const dx = target.x - h.x;
    const dy = target.y - h.y;
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    return { dirX: dx / l, dirY: dy / l, dist: l, tx: target.x, ty: target.y, target };
  }
  return { dirX, dirY, dist: 0, tx: h.x, ty: h.y, target: null };
}

export function updateChannels(world: World): void {
  const now = world.time;
  for (const h of world.heroes) {
    const c = h.channel;
    if (!c || !h.alive) continue;
    const def = c.def;

    let target: HeroState | null = null;
    if (def.lockTarget) {
      target = findHero(world, c.targetId);
      if (!target || !target.alive) {
        h.channel = null;
        world.events.push({ t: 'channel', id: h.id, state: 'cancel' });
        continue;
      }
      h.facing = Math.atan2(target.y - h.y, target.x - h.x);
    }

    if (def.onTick && def.interval) {
      const R = def.radius ?? def.range;
      const r0 = Math.min(def.minRadius ?? 0, R);
      while (c.nextTickAt <= now + 1e-9 && c.nextTickAt <= c.endsAt + 1e-6) {
        // Punto aleatorio uniforme en el anillo [r0, R].
        const a = rand(world.rng) * Math.PI * 2;
        const d = Math.sqrt(rand(world.rng) * (R * R - r0 * r0) + r0 * r0);
        const px = h.x + Math.cos(a) * d;
        const py = h.y + Math.sin(a) * d;
        executeAbility(world, h, def.onTick, c.slot, {
          dirX: Math.cos(a),
          dirY: Math.sin(a),
          dist: d,
          tx: px,
          ty: py,
          target: null,
        });
        c.nextTickAt += def.interval;
      }
    }

    if (now + 1e-9 >= c.endsAt) {
      h.channel = null;
      if (def.onComplete) executeAbility(world, h, def.onComplete, c.slot, aimFrom(h, c.dirX, c.dirY, target));
      world.events.push({ t: 'channel', id: h.id, state: 'end' });
    }
  }
}
