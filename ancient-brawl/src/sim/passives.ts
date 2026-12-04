// Pasivas data-driven. Cada `type` de PassiveDef se resuelve aquí (salvo
// 'crit' y 'killMaxHp', que viven en combat.ts porque dependen del daño).

import type { CastModifiers } from './abilities/common';
import { enemiesInCircle, NO_MODS } from './abilities/common';
import { applyEffects, dealDamage } from './combat';
import type { Slot } from './defs';
import { getHeroDef } from './heroDefs';
import { addStack } from './status';
import type { HeroState, World } from './types';

/** Modificadores al lanzar (ej. Headshot cada N básicos). */
export function beforeCastPassives(_world: World, hero: HeroState, slot: Slot): CastModifiers {
  const p = getHeroDef(hero.defId).passive;
  if (p.type === 'everyNthBasic' && slot === 'basic' && (hero.basicCount + 1) % p.n === 0) {
    return { bonusDamage: p.bonusDamage ?? 0, extraEffects: p.effects, empowered: true };
  }
  return NO_MODS;
}

/** Efectos después de lanzar (Fiery Soul, Aftershock). */
export function afterCastPassives(world: World, hero: HeroState, slot: Slot): void {
  const p = getHeroDef(hero.defId).passive;
  if (p.type === 'castStacks' && p.slots.includes(slot)) {
    addStack(world, hero, 'haste', 'castStacks:move', p.duration, p.moveSpeedPerStack, p.maxStacks);
    const s = addStack(world, hero, 'attackSpeed', 'castStacks:atk', p.duration, p.attackSpeedPerStack, p.maxStacks);
    world.events.push({ t: 'text', id: hero.id, text: `${p.name} x${s.stacks}`, color: 0xffa040 });
  } else if (p.type === 'castShockwave' && p.slots.includes(slot) && world.time >= hero.passiveReadyAt) {
    const targets = enemiesInCircle(world, hero.team, hero.x, hero.y, p.radius);
    if (targets.length === 0) return;
    hero.passiveReadyAt = world.time + p.cooldown;
    for (const t of targets) {
      if (p.damage > 0) dealDamage(world, hero, t, p.damage, { slot: null, chargesSuper: false, canCrit: false });
      if (t.alive) applyEffects(world, hero, t, p.effects, hero.x, hero.y);
    }
    world.events.push({ t: 'zone', x: hero.x, y: hero.y, radius: p.radius, color: 0xe8c07a, fx: 'aftershock', slot });
  }
}

/** Multiplicador de recarga de munición por auras aliadas (Arcane Aura). */
export function reloadAuraMultiplier(world: World, hero: HeroState): number {
  let mult = 1;
  for (const a of world.heroes) {
    if (!a.alive || a.team !== hero.team) continue;
    const p = getHeroDef(a.defId).passive;
    if (p.type !== 'reloadAura') continue;
    const dx = a.x - hero.x;
    const dy = a.y - hero.y;
    if (dx * dx + dy * dy <= p.radius * p.radius) mult = Math.max(mult, p.multiplier);
  }
  return mult;
}
