// Tipos 'projectile' (normal, perforante, teledirigido, abanico) y 'hook'.

import type { EffectDef, HookAbility, ProjectileAbility, Slot } from '../defs';
import { applyEffects, dealDamage } from '../combat';
import { findHero, newId } from '../entities';
import { blocksShot, destroyBox, raycast } from '../grid';
import { distToSegment, segmentIntersect } from '../math';
import { isImmune, isInvulnerable } from '../status';
import type { HeroState, ProjectileState, World } from '../types';
import { Tile } from '../types';
import type { CastContext } from './common';
import { breaksWallsFor, DEG, totalDamage, totalEffects } from './common';

interface SpawnOpts {
  dirX: number;
  dirY: number;
  speed: number;
  radius: number;
  range: number;
  damage: number;
  effects: EffectDef[];
  pierce: boolean;
  homingTargetId: number;
  turnRate: number;
  hook: boolean;
  pullSpeed: number;
  breaksWalls: boolean;
  color: number;
  fx: string;
  empowered: boolean;
}

export function spawnProjectile(world: World, caster: HeroState, slot: Slot, o: SpawnOpts): ProjectileState {
  // Nace un poco delante del héroe para que se vea salir de él.
  const sx = caster.x + o.dirX * caster.radius * 0.6;
  const sy = caster.y + o.dirY * caster.radius * 0.6;
  const p: ProjectileState = {
    id: newId(world),
    ownerId: caster.id,
    team: caster.team,
    slot,
    x: sx,
    y: sy,
    prevX: sx,
    prevY: sy,
    dirX: o.dirX,
    dirY: o.dirY,
    speed: o.speed,
    radius: o.radius,
    maxDist: o.range,
    traveled: 0,
    pierce: o.pierce,
    hitIds: [],
    damage: o.damage,
    effects: o.effects,
    breaksWalls: o.breaksWalls,
    homingTargetId: o.homingTargetId,
    turnRate: o.turnRate,
    hook: o.hook,
    pullSpeed: o.pullSpeed,
    returning: false,
    color: o.color,
    fx: o.fx,
    empowered: o.empowered,
    dead: false,
  };
  world.projectiles.push(p);
  return p;
}

export function castProjectile(ctx: CastContext): boolean {
  const def = ctx.def as ProjectileAbility;
  const count = Math.max(1, def.count ?? 1);
  const spread = (def.spreadDeg ?? 0) * DEG;
  const base = Math.atan2(ctx.dirY, ctx.dirX);
  const homing = (def.homingTurnDeg ?? 0) > 0;
  for (let i = 0; i < count; i++) {
    const a = count > 1 ? base + (i / (count - 1) - 0.5) * spread : base;
    spawnProjectile(ctx.world, ctx.caster, ctx.slot, {
      dirX: Math.cos(a),
      dirY: Math.sin(a),
      speed: def.speed,
      radius: def.radius,
      range: def.range,
      damage: totalDamage(ctx),
      effects: totalEffects(ctx),
      pierce: !!def.pierce,
      homingTargetId: homing && ctx.target ? ctx.target.id : -1,
      turnRate: (def.homingTurnDeg ?? 0) * DEG,
      hook: false,
      pullSpeed: 0,
      breaksWalls: breaksWallsFor(def, ctx.slot),
      color: def.color,
      fx: def.fx ?? 'bullet',
      empowered: ctx.mods.empowered,
    });
  }
  return true;
}

export function castHook(ctx: CastContext): boolean {
  const def = ctx.def as HookAbility;
  spawnProjectile(ctx.world, ctx.caster, ctx.slot, {
    dirX: ctx.dirX,
    dirY: ctx.dirY,
    speed: def.speed,
    radius: def.radius,
    range: def.range,
    damage: totalDamage(ctx),
    effects: totalEffects(ctx),
    pierce: false,
    homingTargetId: -1,
    turnRate: 0,
    hook: true,
    pullSpeed: def.pullSpeed,
    breaksWalls: breaksWallsFor(def, ctx.slot),
    color: def.color,
    fx: def.fx ?? 'hook',
    empowered: false,
  });
  return true;
}

function endProjectile(world: World, p: ProjectileState, reason: 'wall' | 'range' | 'hit'): void {
  if (p.hook && reason !== 'hit') {
    // El gancho que falla vuelve hacia Pudge (sólo visual, ya no golpea).
    p.returning = true;
    return;
  }
  p.dead = true;
  world.events.push({ t: 'projEnd', x: p.x, y: p.y, color: p.color, fx: p.fx, reason });
}

function onProjectileHit(world: World, p: ProjectileState, h: HeroState): void {
  p.hitIds.push(h.id);
  const src = findHero(world, p.ownerId);
  const now = world.time;
  if (isInvulnerable(h, now)) {
    // Los proyectiles se estrellan contra objetivos invulnerables.
    if (!p.pierce) endProjectile(world, p, 'hit');
    return;
  }
  // Origen del golpe: "detrás" del objetivo según la dirección del proyectil (empujes).
  const ox = h.x - p.dirX;
  const oy = h.y - p.dirY;
  if (p.damage > 0) dealDamage(world, src, h, p.damage, { slot: p.slot });
  if (h.alive) applyEffects(world, src, h, p.effects, ox, oy);
  if (p.hook && h.alive && src && src.alive && !isImmune(h, now)) {
    applyEffects(world, src, h, [{ type: 'pull', speed: p.pullSpeed }], src.x, src.y);
  }
  if (!p.pierce) endProjectile(world, p, 'hit');
}

/** ¿El segmento (x0,y0)-(x1,y1) choca con alguna pared temporal? Devuelve t o -1. */
function hitsTempWall(world: World, x0: number, y0: number, x1: number, y1: number, r: number): number {
  let best = -1;
  for (const w of world.walls) {
    if (w.dead) continue;
    const t = segmentIntersect(x0, y0, x1, y1, w.ax, w.ay, w.bx, w.by);
    if (t >= 0 && (best < 0 || t < best)) best = t;
    else if (distToSegment(x1, y1, w.ax, w.ay, w.bx, w.by) <= w.halfWidth + r) {
      if (best < 0) best = 1;
    }
  }
  return best;
}

const SUBSTEP = 0.2;

export function updateProjectiles(world: World): void {
  const dt = world.dt;
  for (const p of world.projectiles) {
    if (p.dead) continue;
    p.prevX = p.x;
    p.prevY = p.y;

    if (p.returning) {
      const owner = findHero(world, p.ownerId);
      if (!owner || !owner.alive) {
        p.dead = true;
        continue;
      }
      const dx = owner.x - p.x;
      const dy = owner.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = p.speed * 1.4 * dt;
      if (d <= step + owner.radius * 0.5) {
        p.dead = true;
        continue;
      }
      p.dirX = dx / d;
      p.dirY = dy / d;
      p.x += p.dirX * step;
      p.y += p.dirY * step;
      continue;
    }

    // Teledirigido: gira hacia el objetivo fijado.
    if (p.homingTargetId >= 0) {
      const t = findHero(world, p.homingTargetId);
      if (t && t.alive) {
        const want = Math.atan2(t.y - p.y, t.x - p.x);
        const cur = Math.atan2(p.dirY, p.dirX);
        let diff = want - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = p.turnRate * dt;
        const na = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        p.dirX = Math.cos(na);
        p.dirY = Math.sin(na);
      }
    }

    let step = p.speed * dt;
    if (p.traveled + step > p.maxDist) step = Math.max(0, p.maxDist - p.traveled);
    const n = Math.max(1, Math.ceil(step / SUBSTEP));
    const sx = (p.dirX * step) / n;
    const sy = (p.dirY * step) / n;

    for (let i = 0; i < n && !p.dead && !p.returning; i++) {
      const nx = p.x + sx;
      const ny = p.y + sy;
      // Muros y cajas (los súpers rompen cajas y siguen).
      const hit = raycast(world.map, p.x, p.y, nx, ny, (tile, tx, ty) => {
        if (tile === Tile.Box && p.breaksWalls) {
          destroyBox(world, tx, ty);
          return false;
        }
        return blocksShot(tile);
      });
      if (hit) {
        p.x = hit.x - p.dirX * 0.02;
        p.y = hit.y - p.dirY * 0.02;
        endProjectile(world, p, 'wall');
        break;
      }
      const wt = hitsTempWall(world, p.x, p.y, nx, ny, p.radius);
      if (wt >= 0) {
        p.x += sx * wt;
        p.y += sy * wt;
        endProjectile(world, p, 'wall');
        break;
      }
      p.x = nx;
      p.y = ny;
      p.traveled += step / n;
      for (const h of world.heroes) {
        if (!h.alive || h.team === p.team || p.hitIds.includes(h.id)) continue;
        const reach = p.radius + h.radius;
        if ((h.x - p.x) ** 2 + (h.y - p.y) ** 2 <= reach * reach) {
          onProjectileHit(world, p, h);
          if (p.dead || p.returning) break;
        }
      }
    }
    if (!p.dead && !p.returning && p.traveled >= p.maxDist - 1e-6) endProjectile(world, p, 'range');
  }
}
