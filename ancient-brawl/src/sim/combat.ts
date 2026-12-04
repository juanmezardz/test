// Daño, curación, muertes y aplicación de efectos.

import { HIT_REVEAL_TIME, RESPAWN_TIME } from './constants';
import type { EffectDef, Slot } from './defs';
import { findHero } from './entities';
import { getHeroDef } from './heroDefs';
import { normalize } from './math';
import { chance } from './rng';
import { addStatus, DOT_INTERVAL, isImmune, isInvulnerable } from './status';
import type { HeroState, World } from './types';
import { onHeroDeath } from './modes/mode';

export interface DamageOpts {
  /** Slot de la habilidad que causa el daño (null = otra fuente). */
  slot: Slot | null;
  /** El daño del básico carga el súper. Por defecto: slot === 'basic'. */
  chargesSuper?: boolean;
  /** Permite críticos (pasiva). Por defecto true. */
  canCrit?: boolean;
  /** Daño por tiempo (no muestra número grande, no crítico). */
  dot?: boolean;
}

/**
 * Aplica daño de `src` (puede ser null) a `target`. Devuelve el daño real.
 * Maneja invulnerabilidad, críticos, carga de súper, revelado en arbustos y
 * la muerte.
 */
export function dealDamage(
  world: World,
  src: HeroState | null,
  target: HeroState,
  amount: number,
  opts: DamageOpts,
): number {
  if (!target.alive || amount <= 0) return 0;
  const now = world.time;
  if (isInvulnerable(target, now)) return 0;

  let dmg = amount;
  let crit = false;
  if (src && !opts.dot && opts.canCrit !== false && opts.slot) {
    const passive = getHeroDef(src.defId).passive;
    if (passive.type === 'crit' && passive.slots.includes(opts.slot) && chance(world.rng, passive.chance)) {
      dmg *= passive.multiplier;
      crit = true;
    }
  }
  dmg = Math.max(1, Math.round(dmg));

  target.hp -= dmg;
  target.lastCombatAt = now;
  target.revealedUntil = Math.max(target.revealedUntil, now + HIT_REVEAL_TIME);
  world.events.push({ t: 'damage', id: target.id, src: src ? src.id : -1, amount: dmg, crit, x: target.x, y: target.y, dot: !!opts.dot });

  if (src && src.team !== target.team) {
    src.damageDealt += dmg;
    const charges = opts.chargesSuper ?? opts.slot === 'basic';
    if (charges) {
      const def = getHeroDef(src.defId);
      src.superCharge = Math.min(1, src.superCharge + dmg / def.superChargeDamage);
    }
  }

  if (target.hp <= 0) killHero(world, target, src);
  return dmg;
}

export function healHero(world: World, h: HeroState, amount: number): number {
  if (!h.alive) return 0;
  const healed = Math.min(h.maxHp - h.hp, Math.round(amount));
  if (healed <= 0) return 0;
  h.hp += healed;
  world.events.push({ t: 'heal', id: h.id, amount: healed, x: h.x, y: h.y });
  return healed;
}

export function killHero(world: World, target: HeroState, killer: HeroState | null): void {
  target.hp = 0;
  target.alive = false;
  target.deaths++;
  target.respawnAt = world.time + RESPAWN_TIME;
  target.statuses = [];
  target.forced = null;
  target.channel = null;
  target.chain = null;
  target.vx = 0;
  target.vy = 0;
  world.events.push({ t: 'death', id: target.id, killer: killer ? killer.id : -1, x: target.x, y: target.y });

  if (killer && killer !== target && killer.team !== target.team) {
    killer.kills++;
    const passive = getHeroDef(killer.defId).passive;
    if (passive.type === 'killMaxHp' && !target.isDummy) {
      killer.bonusMaxHp += passive.amount;
      killer.maxHp += passive.amount;
      if (killer.alive) killer.hp += passive.amount;
      world.events.push({ t: 'text', id: killer.id, text: `+${passive.amount} vida máx.`, color: 0x9be05a });
    }
  }
  onHeroDeath(world, target);
}

/** Cancela la canalización del héroe (por stun, empuje o muerte). */
export function interruptChannel(world: World, h: HeroState): void {
  if (!h.channel) return;
  h.channel = null;
  world.events.push({ t: 'channel', id: h.id, state: 'cancel' });
}

const CC_TYPES = new Set(['slow', 'stun', 'root', 'knockback', 'pull']);

/**
 * Aplica una lista de efectos a `target`. `originX/Y` es el punto desde donde
 * "viene" el golpe (para empujes).
 */
export function applyEffects(
  world: World,
  src: HeroState | null,
  target: HeroState,
  effects: readonly EffectDef[] | undefined,
  originX: number,
  originY: number,
): void {
  if (!effects || effects.length === 0 || !target.alive) return;
  const now = world.time;
  const isSelf = src === target;
  if (!isSelf && isInvulnerable(target, now)) return;
  const immune = isImmune(target, now);
  const srcId = src ? src.id : -1;
  let immuneShown = false;

  for (const e of effects) {
    if (!isSelf && immune && CC_TYPES.has(e.type)) {
      if (!immuneShown) {
        world.events.push({ t: 'text', id: target.id, text: 'Inmune', color: 0xffd166 });
        immuneShown = true;
      }
      continue;
    }
    switch (e.type) {
      case 'slow':
        addStatus(world, target, 'slow', e.duration, e.amount, srcId);
        world.events.push({ t: 'status', id: target.id, status: 'slow' });
        break;
      case 'stun':
        addStatus(world, target, 'stun', e.duration, 1, srcId, 'stun');
        interruptChannel(world, target);
        world.events.push({ t: 'status', id: target.id, status: 'stun' });
        break;
      case 'root':
        addStatus(world, target, 'root', e.duration, 1, srcId, 'root');
        world.events.push({ t: 'status', id: target.id, status: 'root' });
        break;
      case 'dot':
        addStatus(world, target, 'dot', e.duration, e.dps, srcId);
        break;
      case 'invulnerable':
        addStatus(world, target, 'invulnerable', e.duration, 1, srcId, 'invulnerable');
        break;
      case 'immune':
        addStatus(world, target, 'immune', e.duration, 1, srcId, 'immune');
        // La inmunidad limpia los controles activos.
        target.statuses = target.statuses.filter((s) => !(s.type === 'slow' || s.type === 'stun' || s.type === 'root'));
        world.events.push({ t: 'status', id: target.id, status: 'immune' });
        break;
      case 'haste':
        addStatus(world, target, 'haste', e.duration, e.amount, srcId);
        break;
      case 'knockback': {
        if (target.chain) break;
        const d = normalize(target.x - originX, target.y - originY, { x: Math.cos(target.facing + Math.PI), y: Math.sin(target.facing + Math.PI) });
        target.forced = {
          kind: 'knockback',
          dirX: d.x,
          dirY: d.y,
          speed: e.speed ?? 14,
          remaining: e.distance,
          towardId: -1,
          until: now + 1,
          leap: null,
          slot: 'basic',
        };
        interruptChannel(world, target);
        world.events.push({ t: 'status', id: target.id, status: 'knockback' });
        break;
      }
      case 'pull': {
        if (!src || target.chain) break;
        target.forced = {
          kind: 'pull',
          dirX: 0,
          dirY: 0,
          speed: e.speed,
          remaining: 0,
          towardId: src.id,
          until: now + 2,
          leap: null,
          slot: 'super',
        };
        interruptChannel(world, target);
        world.events.push({ t: 'status', id: target.id, status: 'pull' });
        break;
      }
    }
  }
}

/** Procesa los ticks de daño por tiempo de un héroe. */
export function processDots(world: World, h: HeroState): void {
  const now = world.time;
  for (const s of h.statuses) {
    if (s.type !== 'dot' || !h.alive) continue;
    while (s.nextTick <= now && s.nextTick <= s.until + 1e-6) {
      s.nextTick += DOT_INTERVAL;
      const src = findHero(world, s.sourceId);
      dealDamage(world, src, h, s.amount * DOT_INTERVAL, { slot: null, dot: true, chargesSuper: false });
      if (!h.alive) return;
    }
  }
}
