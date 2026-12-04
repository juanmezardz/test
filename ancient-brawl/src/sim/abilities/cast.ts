// Lanzamiento de habilidades: valida recursos (munición, súper, enfriamiento),
// resuelve el apuntado (manual o auto-aim), aplica pasivas y llama al
// ejecutor del tipo de habilidad.

import { ATTACK_REVEAL_TIME } from '../constants';
import type { AbilityDef, Slot } from '../defs';
import { applyEffects } from '../combat';
import { nearestVisibleEnemy } from '../entities';
import { getHeroDef } from '../heroDefs';
import type { CastCommand } from '../input';
import { angleDiff } from '../math';
import { attackSpeedMultiplier, canAct } from '../status';
import type { HeroState, World } from '../types';
import type { AimResult, CastModifiers } from './common';
import { effectiveReach, isSelfCast, needsTarget, NO_MODS } from './common';
import { EXECUTORS } from './registry';
import { afterCastPassives, beforeCastPassives } from '../passives';

/** Tolerancia angular para fijar objetivo con apuntado manual. */
const TARGET_PICK_ANGLE = 45 * (Math.PI / 180);

function aimAt(hero: HeroState, target: HeroState, range: number): AimResult {
  const dx = target.x - hero.x;
  const dy = target.y - hero.y;
  const l = Math.sqrt(dx * dx + dy * dy);
  const dirX = l > 1e-6 ? dx / l : Math.cos(hero.facing);
  const dirY = l > 1e-6 ? dy / l : Math.sin(hero.facing);
  const dist = Math.min(l, range);
  return { dirX, dirY, dist, tx: hero.x + dirX * dist, ty: hero.y + dirY * dist, target };
}

/** Elige el enemigo visible más alineado con la dirección apuntada. */
function pickTargetAlongAim(world: World, hero: HeroState, dirX: number, dirY: number, range: number): HeroState | null {
  const aimAngle = Math.atan2(dirY, dirX);
  let best: HeroState | null = null;
  let bestScore = Infinity;
  for (const h of world.heroes) {
    if (!h.alive || h.team === hero.team || !h.visibleTo[hero.team]) continue;
    const dx = h.x - hero.x;
    const dy = h.y - hero.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d - h.radius > range) continue;
    const da = Math.abs(angleDiff(aimAngle, Math.atan2(dy, dx)));
    if (da > TARGET_PICK_ANGLE) continue;
    const score = da * 6 + d * 0.15;
    if (score < bestScore) {
      bestScore = score;
      best = h;
    }
  }
  return best;
}

/**
 * Convierte el comando del jugador/bot en un apuntado concreto. Devuelve
 * null si la habilidad necesita objetivo y no hay ninguno.
 */
export function resolveAim(world: World, hero: HeroState, def: AbilityDef, cmd: CastCommand): AimResult | null {
  const range = def.range;
  const reach = effectiveReach(def);
  const fx = Math.cos(hero.facing);
  const fy = Math.sin(hero.facing);

  if (def.kind === 'beam' && def.targeting === 'nearest') {
    const t = nearestVisibleEnemy(world, hero.team, hero.x, hero.y, range);
    return t ? aimAt(hero, t, range) : null;
  }

  if (cmd.auto) {
    const t = nearestVisibleEnemy(world, hero.team, hero.x, hero.y, reach);
    if (t) return aimAt(hero, t, range);
    if (needsTarget(def)) return null;
    const dist = isSelfCast(def) ? 0 : range;
    return { dirX: fx, dirY: fy, dist, tx: hero.x + fx * dist, ty: hero.y + fy * dist, target: null };
  }

  const l = Math.sqrt(cmd.aimX * cmd.aimX + cmd.aimY * cmd.aimY);
  const dirX = l > 1e-4 ? cmd.aimX / l : fx;
  const dirY = l > 1e-4 ? cmd.aimY / l : fy;
  if (needsTarget(def)) {
    const t = pickTargetAlongAim(world, hero, dirX, dirY, reach);
    return t ? aimAt(hero, t, range) : null;
  }
  const dist = Math.min(l, range);
  return { dirX, dirY, dist, tx: hero.x + dirX * dist, ty: hero.y + dirY * dist, target: null };
}

/**
 * Ejecuta una habilidad con un apuntado ya resuelto, SIN validar ni gastar
 * recursos. La usan las canalizaciones para sus sub-habilidades.
 */
export function executeAbility(
  world: World,
  caster: HeroState,
  def: AbilityDef,
  slot: Slot,
  aim: AimResult,
  mods: CastModifiers = NO_MODS,
): boolean {
  const exec = EXECUTORS[def.kind];
  if (!exec) return false;
  return exec({ world, caster, def, slot, mods, ...aim });
}

/** Intenta usar una habilidad. Devuelve true si se lanzó. */
export function tryCast(world: World, hero: HeroState, cmd: CastCommand): boolean {
  const now = world.time;
  if (!canAct(hero, now)) return false;
  const heroDef = getHeroDef(hero.defId);
  const slot = cmd.slot;
  const def: AbilityDef = heroDef[slot];

  if (slot === 'basic' && (hero.ammo < 1 || hero.attackLock > 0)) return false;
  if (slot === 'super' && hero.superCharge < 1) return false;
  if (slot === 'gadget' && hero.gadgetCd > 0) return false;

  const aim = resolveAim(world, hero, def, cmd);
  if (!aim) {
    world.events.push({ t: 'castFail', id: hero.id, slot, reason: 'Sin objetivo' });
    return false;
  }

  const mods = beforeCastPassives(world, hero, slot);
  if (!executeAbility(world, hero, def, slot, aim, mods)) {
    world.events.push({ t: 'castFail', id: hero.id, slot, reason: 'No se puede' });
    return false;
  }

  // Gastar recursos.
  if (slot === 'basic') {
    hero.ammo -= 1;
    hero.attackLock = heroDef.basic.cooldown / attackSpeedMultiplier(hero, now);
    hero.basicCount++;
  } else if (slot === 'super') {
    hero.superCharge = 0;
  } else {
    hero.gadgetCd = heroDef.gadget.cooldown;
  }

  hero.facing = Math.atan2(aim.dirY, aim.dirX);
  hero.lastCombatAt = now;
  hero.revealedUntil = Math.max(hero.revealedUntil, now + ATTACK_REVEAL_TIME);
  if (def.selfEffects) applyEffects(world, hero, hero, def.selfEffects, hero.x, hero.y);

  world.events.push({
    t: 'cast',
    id: hero.id,
    slot,
    kind: def.kind,
    x: hero.x,
    y: hero.y,
    angle: hero.facing,
    range: def.range,
    halfAngle: def.kind === 'cone' ? (def.angleDeg / 2) * (Math.PI / 180) : 0,
    color: def.color,
    fx: def.fx ?? def.kind,
    name: def.name,
  });

  afterCastPassives(world, hero, slot);
  return true;
}
