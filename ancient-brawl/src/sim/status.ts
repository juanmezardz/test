// Estados alterados (slow, stun, root, DoT, invulnerable, inmune, haste...).

import type { HeroState, StatusEffect, StatusType, World } from './types';

export const DOT_INTERVAL = 0.5;

export function hasStatus(h: HeroState, type: StatusType, now: number): boolean {
  for (const s of h.statuses) if (s.type === type && s.until > now) return true;
  return false;
}

export function isInvulnerable(h: HeroState, now: number): boolean {
  return h.chain !== null || h.spawnProtectedUntil > now || hasStatus(h, 'invulnerable', now);
}

export function isImmune(h: HeroState, now: number): boolean {
  return hasStatus(h, 'immune', now);
}

export function isStunned(h: HeroState, now: number): boolean {
  return hasStatus(h, 'stun', now);
}

/** ¿Puede caminar por su cuenta? */
export function canMove(h: HeroState, now: number): boolean {
  if (!h.alive || h.forced || h.chain) return false;
  if (h.channel && !h.channel.def.canMove) return false;
  return !hasStatus(h, 'stun', now) && !hasStatus(h, 'root', now);
}

/** ¿Puede usar habilidades? */
export function canAct(h: HeroState, now: number): boolean {
  if (!h.alive || h.forced || h.chain || h.channel) return false;
  return !hasStatus(h, 'stun', now);
}

/** Multiplicador de velocidad: el slow más fuerte manda; los haste se suman. */
export function moveSpeedMultiplier(h: HeroState, now: number): number {
  let slow = 0;
  let haste = 0;
  for (const s of h.statuses) {
    if (s.until <= now) continue;
    if (s.type === 'slow') slow = Math.max(slow, s.amount);
    else if (s.type === 'haste') haste += s.amount * Math.max(1, s.stacks);
  }
  return Math.max(0.15, (1 - slow) * (1 + haste));
}

/** Multiplicador de velocidad de ataque (recarga y tiempo entre disparos). */
export function attackSpeedMultiplier(h: HeroState, now: number): number {
  let bonus = 0;
  for (const s of h.statuses) {
    if (s.until > now && s.type === 'attackSpeed') bonus += s.amount * Math.max(1, s.stacks);
  }
  return 1 + bonus;
}

/**
 * Agrega o refresca un estado. Estados con la misma `key` no se duplican: se
 * extiende la duración y se queda el valor más fuerte.
 */
export function addStatus(
  world: World,
  h: HeroState,
  type: StatusType,
  duration: number,
  amount: number,
  sourceId: number,
  key = '',
): StatusEffect {
  const now = world.time;
  const k = key || `${type}:${sourceId}`;
  const existing = h.statuses.find((s) => s.key === k && s.until > now);
  if (existing) {
    existing.until = Math.max(existing.until, now + duration);
    existing.amount = Math.max(existing.amount, amount);
    return existing;
  }
  const s: StatusEffect = {
    type,
    until: now + duration,
    amount,
    sourceId,
    nextTick: now + DOT_INTERVAL,
    stacks: 1,
    key: k,
  };
  h.statuses.push(s);
  return s;
}

/** Suma una carga a un estado acumulable (refresca la duración). */
export function addStack(
  world: World,
  h: HeroState,
  type: StatusType,
  key: string,
  duration: number,
  amountPerStack: number,
  maxStacks: number,
): StatusEffect {
  const now = world.time;
  const existing = h.statuses.find((s) => s.key === key && s.until > now);
  if (existing) {
    existing.stacks = Math.min(maxStacks, existing.stacks + 1);
    existing.until = now + duration;
    existing.amount = amountPerStack;
    return existing;
  }
  const s: StatusEffect = {
    type,
    until: now + duration,
    amount: amountPerStack,
    sourceId: h.id,
    nextTick: 0,
    stacks: 1,
    key,
  };
  h.statuses.push(s);
  return s;
}

export function stacksOf(h: HeroState, key: string, now: number): number {
  for (const s of h.statuses) if (s.key === key && s.until > now) return s.stacks;
  return 0;
}

/** Quita los estados vencidos. Los DoT se procesan en combat.ts. */
export function pruneStatuses(h: HeroState, now: number): void {
  if (h.statuses.length === 0) return;
  h.statuses = h.statuses.filter((s) => s.until > now);
}
