// Táctica de combate de los bots: a quién disparar y cuándo vale la pena
// usar la súper o el gadget. Es GENÉRICO: evalúa cualquier habilidad según
// su tipo (`kind`), su daño, sus efectos y las pistas `ai` de los datos, así
// que un héroe nuevo funciona con bots sin código extra.

import { breaksWallsFor } from '../abilities/common';
import type { AbilityDef, EffectDef, Slot } from '../defs';
import { raycast } from '../grid';
import { angleDiff, distToSegment, segmentIntersect } from '../math';
import type { RngState } from '../rng';
import { isInvulnerable } from '../status';
import type { HeroState, World } from '../types';
import { Tile } from '../types';

export interface AiEnemy {
  h: HeroState;
  dist: number;
}

/** Lo que el bot "sabe" al decidir (sólo enemigos visibles para su equipo). */
export interface AiContext {
  world: World;
  me: HeroState;
  rng: RngState;
  /** Enemigos visibles a los que ya reaccionó. */
  enemies: AiEnemy[];
  /** Todos los enemigos visibles (para chequeos de seguridad). */
  visible: AiEnemy[];
  /** Objetivo preferido (se le da un pequeño bonus). */
  focusId: number;
  retreating: boolean;
  /** Fracción de la predicción de movimiento (puntería imperfecta). */
  lead: number;
}

export interface AbilityChoice {
  aimX: number;
  aimY: number;
  score: number;
  targetId: number;
  /** true = apuntado a un punto (áreas); false = sólo importa la dirección. */
  point: boolean;
}

/**
 * Línea de tiro que también respeta las paredes temporales. Con
 * `throughBoxes` las cajas no cuentan (los súpers las rompen y siguen).
 */
export function lineOfFire(world: World, x0: number, y0: number, x1: number, y1: number, throughBoxes = false): boolean {
  const hit = raycast(world.map, x0, y0, x1, y1, (t) => t === Tile.Wall || (t === Tile.Box && !throughBoxes));
  if (hit) return false;
  for (const w of world.walls) {
    if (w.dead) continue;
    if (segmentIntersect(x0, y0, x1, y1, w.ax, w.ay, w.bx, w.by) >= 0) return false;
    if (distToSegment(x1, y1, w.ax, w.ay, w.bx, w.by) < w.halfWidth) return false;
  }
  return true;
}

/** Posición futura estimada de `t` (si el ataque tarda `delay` s + viaje a `speed`). */
export function predict(ctx: AiContext, t: HeroState, speed: number | null, delay: number): { x: number; y: number } {
  const { me, lead } = ctx;
  let time = delay + (speed ? Math.hypot(t.x - me.x, t.y - me.y) / speed : 0);
  let px = t.x + t.vx * time * lead;
  let py = t.y + t.vy * time * lead;
  if (speed) {
    time = delay + Math.hypot(px - me.x, py - me.y) / speed;
    px = t.x + t.vx * time * lead;
    py = t.y + t.vy * time * lead;
  }
  return { x: px, y: py };
}

function dotDamage(effects: readonly EffectDef[] | undefined): number {
  let d = 0;
  for (const e of effects ?? []) if (e.type === 'dot') d += e.dps * e.duration;
  return d;
}

/** Valor aproximado del control de masas (en "fracciones de vida"). */
function ccValue(effects: readonly EffectDef[] | undefined): number {
  let v = 0;
  for (const e of effects ?? []) {
    if (e.type === 'stun' || e.type === 'root') v += 0.5;
    else if (e.type === 'pull') v += 0.6;
    else if (e.type === 'slow') v += 0.15;
    else if (e.type === 'knockback') v += 0.1;
  }
  return v;
}

/** Cuánto vale hacerle `dmg` de daño (y `cc` de control) a `e`. */
function valueOn(e: HeroState, dmg: number, cc: number): number {
  const hp = Math.max(1, e.hp);
  let v = Math.min(1, dmg / hp) + cc;
  if (dmg >= hp) v += 1; // ¡lo mata!
  if (e.gems > 0) v *= 1 + Math.min(0.6, e.gems * 0.08);
  return v;
}

function enemiesNear(ctx: AiContext, x: number, y: number, r: number, delay = 0): HeroState[] {
  const out: HeroState[] = [];
  for (const e of ctx.enemies) {
    const p = delay > 0 ? predict(ctx, e.h, null, delay) : e.h;
    if (Math.hypot(p.x - x, p.y - y) <= r + e.h.radius * 0.5) out.push(e.h);
  }
  return out;
}

function enemiesAlongLine(ctx: AiContext, dirX: number, dirY: number, from: number, length: number, halfWidth: number): HeroState[] {
  const { me } = ctx;
  const ax = me.x + dirX * from;
  const ay = me.y + dirY * from;
  const bx = me.x + dirX * (from + length);
  const by = me.y + dirY * (from + length);
  return ctx.enemies.filter((e) => distToSegment(e.h.x, e.h.y, ax, ay, bx, by) <= halfWidth + e.h.radius * 0.6).map((e) => e.h);
}

function sum(list: HeroState[], dmg: number, cc: number): number {
  let s = 0;
  for (const e of list) s += valueOn(e, dmg, cc);
  return s;
}

/** Daño total esperado de una zona persistente (los enemigos suelen salirse). */
function zoneDamage(tickDamage: number, duration: number, interval: number, stay: number): number {
  return interval > 0 ? tickDamage * (duration / interval) * stay : 0;
}

function choice(ctx: AiContext, x: number, y: number, score: number, targetId: number, point: boolean): AbilityChoice {
  return { aimX: x - ctx.me.x, aimY: y - ctx.me.y, score, targetId, point };
}

/**
 * Evalúa usar `def` ahora. Devuelve el mejor apuntado y su puntaje (≈ cuánta
 * vida enemiga quita, + control, + bonus por matar) o null si no tiene sentido.
 */
export function evaluateAbility(ctx: AiContext, def: AbilityDef, slot: Slot): AbilityChoice | null {
  const { me, world } = ctx;
  const now = world.time;
  const hints = def.ai ?? {};
  const through = breaksWallsFor(def, slot);
  const los = (x0: number, y0: number, x1: number, y1: number): boolean => lineOfFire(world, x0, y0, x1, y1, through);
  const facingX = Math.cos(me.facing);
  const facingY = Math.sin(me.facing);

  // Pistas de los datos.
  if (hints.unsafeIfEnemyCloserThan !== undefined) {
    if (ctx.visible.some((e) => e.dist < hints.unsafeIfEnemyCloserThan!)) return null;
  }
  const targets = ctx.enemies.filter((e) => !isInvulnerable(e.h, now));
  if (targets.length === 0) return null;
  const minTargets = hints.minTargets ?? 1;
  const hpOk = (e: HeroState) => hints.targetHpBelow === undefined || e.hp / e.maxHp < hints.targetHpBelow;

  let best: AbilityChoice | null = null;
  const consider = (c: AbilityChoice | null, count: number) => {
    if (!c || count < minTargets) return;
    if (c.targetId === ctx.focusId) c.score += 0.15;
    if (!best || c.score > best.score) best = c;
  };

  const dmgBase = (def.damage ?? 0) + dotDamage(def.effects);
  const cc = ccValue(def.effects);

  switch (def.kind) {
    case 'projectile':
    case 'hook': {
      const speed = def.speed;
      const isHook = def.kind === 'hook';
      const pierce = def.kind === 'projectile' && !!def.pierce;
      const multi = def.kind === 'projectile' && (def.count ?? 1) > 1 ? 1 + ((def.count ?? 1) - 1) * 0.35 : 1;
      for (const t of targets) {
        if (!hpOk(t.h)) continue;
        if (t.dist - t.h.radius > def.range + 0.2) continue;
        if (isHook && t.dist < 2.3) continue;
        const p = def.kind === 'projectile' && def.homingTurnDeg ? t.h : predict(ctx, t.h, speed, 0);
        if (!los(me.x, me.y, p.x, p.y) || !los(me.x, me.y, t.h.x, t.h.y)) continue;
        const pullCc = isHook ? 0.6 : 0;
        let score: number;
        let count = 1;
        if (pierce) {
          const l = Math.hypot(p.x - me.x, p.y - me.y) || 1;
          const hit = enemiesAlongLine(ctx, (p.x - me.x) / l, (p.y - me.y) / l, 0, def.range, def.radius);
          count = Math.max(1, hit.length);
          score = sum(hit.length ? hit : [t.h], dmgBase, cc);
        } else {
          score = valueOn(t.h, dmgBase * multi, cc + pullCc);
        }
        consider(choice(ctx, p.x, p.y, score, t.h.id, false), count);
      }
      break;
    }
    case 'cone': {
      const half = (def.angleDeg / 2) * (Math.PI / 180);
      for (const t of targets) {
        if (!hpOk(t.h) || t.dist - t.h.radius > def.range) continue;
        if (!los(me.x, me.y, t.h.x, t.h.y)) continue;
        const a = Math.atan2(t.h.y - me.y, t.h.x - me.x);
        const hit = ctx.enemies
          .filter((e) => e.dist - e.h.radius <= def.range && Math.abs(angleDiff(a, Math.atan2(e.h.y - me.y, e.h.x - me.x))) <= half)
          .map((e) => e.h);
        consider(choice(ctx, t.h.x, t.h.y, sum(hit, dmgBase, cc), t.h.id, false), hit.length);
      }
      break;
    }
    case 'area': {
      const persist = def.duration && def.duration > 0 ? zoneDamage(def.tickDamage ?? 0, def.duration, def.tickInterval ?? 1, 0.45) : 0;
      const dmgFor = (count: number) => (def.damage ?? 0) + (def.bonusDamagePerTarget ?? 0) * Math.max(0, count - 1) + persist + dotDamage(def.effects);
      if (def.placement === 'self') {
        const hit = enemiesNear(ctx, me.x, me.y, hints.preferredRange ?? def.radius * 0.9, def.delay);
        if (hit.length === 0 || !hit.some(hpOk)) break;
        consider(choice(ctx, me.x + facingX, me.y + facingY, sum(hit, dmgFor(hit.length), cc), hit[0].id, false), hit.length);
      } else {
        for (const t of targets) {
          if (!hpOk(t.h)) continue;
          const reach = def.placement === 'front' ? def.range + def.radius : def.range + def.radius * 0.5;
          if (t.dist > reach) continue;
          let p = predict(ctx, t.h, null, def.delay);
          let cx = p.x;
          let cy = p.y;
          const l = Math.hypot(p.x - me.x, p.y - me.y) || 1;
          const dx = (p.x - me.x) / l;
          const dy = (p.y - me.y) / l;
          if (def.placement === 'front' || l > def.range) {
            cx = me.x + dx * def.range;
            cy = me.y + dy * def.range;
          }
          const hit = enemiesNear(ctx, cx, cy, def.radius * 0.85, def.delay);
          if (!hit.includes(t.h)) continue;
          p = { x: cx, y: cy };
          consider(choice(ctx, p.x, p.y, sum(hit, dmgFor(hit.length), cc), t.h.id, true), hit.length);
        }
      }
      break;
    }
    case 'aura': {
      const r = hints.preferredRange ?? def.radius * 0.85;
      const hit = enemiesNear(ctx, me.x, me.y, r);
      if (hit.length === 0 || !hit.some(hpOk)) break;
      if (def.selfDamagePerSecond && me.hp / me.maxHp < 0.3) break;
      const dmg = (def.damage ?? 0) + zoneDamage(def.tickDamage, def.duration, def.tickInterval, 0.4);
      let score = sum(hit, dmg, cc * 0.6);
      if (def.selfEffects?.some((e) => e.type === 'immune' || e.type === 'invulnerable')) score += 0.15;
      consider(choice(ctx, me.x + facingX, me.y + facingY, score, hit[0].id, false), hit.length);
      break;
    }
    case 'beam': {
      if (def.targeting === 'nearest') {
        // Igual que la simulación: el enemigo visible más cercano.
        const t = ctx.visible.reduce<AiEnemy | null>((a, e) => (!a || e.dist < a.dist ? e : a), null);
        if (!t || t.dist - t.h.radius > def.range || isInvulnerable(t.h, now) || !hpOk(t.h)) break;
        if (!los(me.x, me.y, t.h.x, t.h.y)) break;
        let score = valueOn(t.h, dmgBase, cc);
        if (t.dist < 3.5) score += 0.2; // se acerca: frénalo
        consider(choice(ctx, t.h.x, t.h.y, score, t.h.id, false), 1);
      } else {
        for (const t of targets) {
          if (!hpOk(t.h) || t.dist - t.h.radius > def.range) continue;
          const p = predict(ctx, t.h, null, def.delay);
          if (!los(me.x, me.y, p.x, p.y)) continue;
          const l = Math.hypot(p.x - me.x, p.y - me.y) || 1;
          const hit = def.pierce ? enemiesAlongLine(ctx, (p.x - me.x) / l, (p.y - me.y) / l, 0, def.range, def.width / 2) : [t.h];
          consider(choice(ctx, p.x, p.y, sum(hit.length ? hit : [t.h], dmgBase, cc), t.h.id, false), Math.max(1, hit.length));
        }
      }
      break;
    }
    case 'dash': {
      for (const t of targets) {
        if (!hpOk(t.h) || t.dist - t.h.radius > def.range) continue;
        if (!los(me.x, me.y, t.h.x, t.h.y)) continue;
        if (def.chain) {
          const group = enemiesNear(ctx, t.h.x, t.h.y, def.chain.bounceRadius);
          if (!group.includes(t.h)) group.push(t.h);
          const total = def.chain.hits * (def.damage ?? 0) * 1.1;
          let score = sum(group, total / group.length, cc);
          // Invulnerable mientras dura: también sirve para salvarse.
          if (me.hp / me.maxHp < 0.35) score += 0.5;
          consider(choice(ctx, t.h.x, t.h.y, score, t.h.id, false), group.length);
        } else {
          const hit = enemiesNear(ctx, t.h.x, t.h.y, def.landRadius ?? 1, 0.3);
          consider(choice(ctx, t.h.x, t.h.y, sum(hit.length ? hit : [t.h], dmgBase, cc), t.h.id, true), Math.max(1, hit.length));
        }
      }
      break;
    }
    case 'channel': {
      if (def.lockTarget) {
        const sub = def.onComplete ?? def.onTick;
        const dmg = (sub?.damage ?? 0) + dotDamage(sub?.effects) + dmgBase;
        for (const t of targets) {
          if (!hpOk(t.h) || t.dist - t.h.radius > def.range) continue;
          if (!los(me.x, me.y, t.h.x, t.h.y)) continue;
          consider(choice(ctx, t.h.x, t.h.y, valueOn(t.h, dmg, ccValue(sub?.effects)), t.h.id, false), 1);
        }
      } else {
        if (me.hp / me.maxHp < 0.35) break; // canalizar con poca vida es suicida
        const radius = def.radius ?? def.range;
        const hit = enemiesNear(ctx, me.x, me.y, hints.preferredRange ?? radius * 0.75);
        if (hit.length === 0 || !hit.some(hpOk)) break;
        let dmg = dmgBase;
        let subCc = 0;
        if (def.onTick && def.interval) {
          const sub = def.onTick;
          const subR = sub.kind === 'area' ? sub.radius : 1;
          const ring = Math.max(0.5, radius * radius - (def.minRadius ?? 0) ** 2);
          const perTick = Math.min(1, (subR * subR) / ring);
          dmg += (def.duration / def.interval) * perTick * ((sub.damage ?? 0) + dotDamage(sub.effects)) * 0.7;
          subCc = ccValue(sub.effects);
        }
        if (def.onComplete) dmg += def.onComplete.damage ?? 0;
        consider(choice(ctx, me.x + facingX, me.y + facingY, sum(hit, dmg, subCc), hit[0].id, false), hit.length);
      }
      break;
    }
    case 'wall': {
      const from = def.offset ?? 0.8;
      for (const t of targets) {
        if (!hpOk(t.h) || t.dist > from + def.length) continue;
        const p = predict(ctx, t.h, null, 0.05);
        const l = Math.hypot(p.x - me.x, p.y - me.y) || 1;
        const hit = enemiesAlongLine(ctx, (p.x - me.x) / l, (p.y - me.y) / l, from, def.length, def.thickness / 2 + 0.2);
        if (hit.length === 0) continue;
        let score = sum(hit, dmgBase, cc + 0.3);
        if (hints.defensive && ctx.retreating) score += 0.3;
        consider(choice(ctx, p.x, p.y, score, t.h.id, false), hit.length);
      }
      break;
    }
  }
  return best;
}
