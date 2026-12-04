// Tipos y utilidades compartidas por todos los tipos de habilidad.

import type { AbilityDef, EffectDef, Slot } from '../defs';
import { applyEffects, dealDamage } from '../combat';
import { destroyBox, tileAt } from '../grid';
import { angleDiff } from '../math';
import type { HeroState, World } from '../types';
import { Tile } from '../types';

export const DEG = Math.PI / 180;

/** Modificadores que una pasiva aplica a un lanzamiento (ej. Headshot). */
export interface CastModifiers {
  bonusDamage: number;
  extraEffects: EffectDef[];
  empowered: boolean;
}

export const NO_MODS: CastModifiers = { bonusDamage: 0, extraEffects: [], empowered: false };

/** Apuntado ya resuelto (dirección, distancia y punto objetivo). */
export interface AimResult {
  dirX: number;
  dirY: number;
  /** Distancia apuntada, limitada al rango. */
  dist: number;
  /** Punto apuntado. */
  tx: number;
  ty: number;
  /** Objetivo concreto (auto-aim o habilidades que fijan objetivo). */
  target: HeroState | null;
}

export interface CastContext extends AimResult {
  world: World;
  caster: HeroState;
  def: AbilityDef;
  slot: Slot;
  mods: CastModifiers;
}

/** Ejecuta una habilidad. Devuelve false si no pudo lanzarse (no se gasta). */
export type Executor = (ctx: CastContext) => boolean;

/** Por defecto los súpers rompen paredes destructibles. */
export function breaksWallsFor(def: AbilityDef, slot: Slot): boolean {
  return def.breaksWalls ?? slot === 'super';
}

export function totalDamage(ctx: CastContext): number {
  return (ctx.def.damage ?? 0) + ctx.mods.bonusDamage;
}

export function totalEffects(ctx: CastContext): EffectDef[] {
  const base = ctx.def.effects ?? [];
  return ctx.mods.extraEffects.length ? [...base, ...ctx.mods.extraEffects] : base;
}

/** Golpe estándar: daño + efectos desde un origen. */
export function hitHero(
  world: World,
  src: HeroState | null,
  target: HeroState,
  damage: number,
  effects: readonly EffectDef[],
  slot: Slot,
  originX: number,
  originY: number,
): void {
  if (damage > 0) dealDamage(world, src, target, damage, { slot });
  if (target.alive) applyEffects(world, src, target, effects, originX, originY);
}

/** Rompe todas las cajas cuyo tile toca el círculo. */
export function destroyBoxesInCircle(world: World, x: number, y: number, r: number): void {
  const minTx = Math.floor(x - r);
  const maxTx = Math.floor(x + r);
  const minTy = Math.floor(y - r);
  const maxTy = Math.floor(y + r);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (tileAt(world.map, tx, ty) !== Tile.Box) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) destroyBox(world, tx, ty);
    }
  }
}

/** Rompe las cajas cuyo centro cae dentro del cono. */
export function destroyBoxesInCone(
  world: World,
  x: number,
  y: number,
  angle: number,
  halfAngle: number,
  range: number,
): void {
  const minTx = Math.floor(x - range);
  const maxTx = Math.floor(x + range);
  const minTy = Math.floor(y - range);
  const maxTy = Math.floor(y + range);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (tileAt(world.map, tx, ty) !== Tile.Box) continue;
      const cx = tx + 0.5 - x;
      const cy = ty + 0.5 - y;
      const d = Math.sqrt(cx * cx + cy * cy);
      if (d > range + 0.5) continue;
      if (Math.abs(angleDiff(angle, Math.atan2(cy, cx))) <= halfAngle + 0.2) destroyBox(world, tx, ty);
    }
  }
}

/** Enemigos vivos de `team` dentro de un círculo (contando su radio). */
export function enemiesInCircle(world: World, team: number, x: number, y: number, r: number): HeroState[] {
  const out: HeroState[] = [];
  for (const h of world.heroes) {
    if (!h.alive || h.team === team) continue;
    const reach = r + h.radius;
    if ((h.x - x) ** 2 + (h.y - y) ** 2 <= reach * reach) out.push(h);
  }
  return out;
}

/** Distancia máxima a la que la habilidad puede afectar (para auto-aim e IA). */
export function effectiveReach(def: AbilityDef): number {
  switch (def.kind) {
    case 'area':
      if (def.placement === 'self') return def.radius;
      if (def.placement === 'front') return def.range + def.radius * 0.8;
      return def.range + def.radius * 0.5;
    case 'aura':
      return def.radius;
    case 'channel':
      return def.lockTarget ? def.range : (def.radius ?? def.range);
    case 'dash':
      return def.chain ? def.range : def.range + (def.landRadius ?? 0);
    default:
      return def.range;
  }
}

/** ¿La habilidad se lanza sobre uno mismo (sin dirección)? */
export function isSelfCast(def: AbilityDef): boolean {
  return (
    def.kind === 'aura' ||
    (def.kind === 'area' && def.placement === 'self') ||
    (def.kind === 'channel' && !def.lockTarget)
  );
}

/** ¿Necesita un objetivo concreto para lanzarse? */
export function needsTarget(def: AbilityDef): boolean {
  return !!def.requiresTarget || (def.kind === 'beam' && def.targeting === 'nearest');
}
