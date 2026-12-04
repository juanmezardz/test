// Creación y actualización por tick de los héroes.

import {
  DEFAULT_MAX_AMMO,
  DUMMY_RESET_TIME,
  HERO_RADIUS,
  REGEN_DELAY,
  REGEN_FRACTION,
  REGEN_INTERVAL,
  SPAWN_PROTECTION,
} from './constants';
import { tryCast } from './abilities/cast';
import { onLeapLanded } from './abilities/dash';
import { healHero, interruptChannel, processDots } from './combat';
import { findHero, newId } from './entities';
import { getHeroDef } from './heroDefs';
import type { PlayerInput } from './input';
import type { Vec2 } from './math';
import { findFreeSpotNear, moveCircle } from './physics';
import { reloadAuraMultiplier } from './passives';
import { attackSpeedMultiplier, canAct, canMove, moveSpeedMultiplier, pruneStatuses } from './status';
import type { HeroState, PlayerSlotConfig, World } from './types';
import { Tile } from './types';
import { tileAtPos } from './grid';

export function createHero(world: World, cfg: PlayerSlotConfig, spawn: Vec2): HeroState {
  const def = getHeroDef(cfg.heroId);
  const maxAmmo = def.maxAmmo ?? DEFAULT_MAX_AMMO;
  return {
    id: newId(world),
    team: cfg.team,
    defId: def.id,
    name: cfg.name ?? def.name,
    isBot: cfg.isBot,
    isDummy: !!cfg.isDummy,
    patrol: !!cfg.patrol,
    x: spawn.x,
    y: spawn.y,
    prevX: spawn.x,
    prevY: spawn.y,
    vx: 0,
    vy: 0,
    facing: cfg.team === 0 ? -Math.PI / 2 : Math.PI / 2,
    radius: def.radius ?? HERO_RADIUS,
    hp: def.hp,
    maxHp: def.hp,
    bonusMaxHp: 0,
    ammo: maxAmmo,
    maxAmmo,
    attackLock: 0,
    superCharge: 0,
    gadgetCd: 0,
    alive: true,
    respawnAt: 0,
    lastCombatAt: -999,
    nextRegenAt: 0,
    revealedUntil: 0,
    inBush: false,
    visibleTo: [true, true],
    gems: 0,
    gemsPicked: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    basicCount: 0,
    passiveReadyAt: 0,
    statuses: [],
    forced: null,
    channel: null,
    chain: null,
    spawnX: spawn.x,
    spawnY: spawn.y,
    spawnProtectedUntil: 0,
  };
}

/** Movimiento voluntario, orientación y lanzamiento de habilidades. */
export function applyInput(world: World, h: HeroState, input: PlayerInput): void {
  if (!h.alive) return;
  const now = world.time;
  const def = getHeroDef(h.defId);

  let mx = input.moveX;
  let my = input.moveY;
  const ml = Math.sqrt(mx * mx + my * my);
  if (ml > 1) {
    mx /= ml;
    my /= ml;
  }
  const mobile = canMove(h, now);
  if (mobile && ml > 0.01) {
    const speed = def.speed * moveSpeedMultiplier(h, now);
    moveCircle(world, h, mx * speed * world.dt, my * speed * world.dt);
  }

  // Orientación: hacia donde apunta; si no apunta, hacia donde camina.
  if (canAct(h, now) || (h.channel === null && mobile)) {
    if (input.hasAim && (input.aimX !== 0 || input.aimY !== 0)) h.facing = Math.atan2(input.aimY, input.aimX);
    else if (mobile && ml > 0.1) h.facing = Math.atan2(my, mx);
  }

  if (input.cast) tryCast(world, h, input.cast);
}

/** Empujes, jalones y saltos en curso. */
export function updateForcedMove(world: World, h: HeroState): void {
  const f = h.forced;
  if (!f || !h.alive) return;
  const now = world.time;
  const dt = world.dt;
  if (now > f.until) {
    endForced(world, h);
    return;
  }
  if (f.kind === 'pull') {
    const src = findHero(world, f.towardId);
    if (!src || !src.alive) {
      endForced(world, h);
      return;
    }
    const dx = src.x - h.x;
    const dy = src.y - h.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const stop = src.radius + h.radius + 0.1;
    if (d <= stop) {
      endForced(world, h);
      return;
    }
    const step = Math.min(f.speed * dt, d - stop);
    // El gancho arrastra por encima del agua, pero no a través de muros.
    const moved = moveCircle(world, h, (dx / d) * step, (dy / d) * step, true);
    if (moved < step * 0.2) endForced(world, h);
    return;
  }
  const step = Math.min(f.speed * dt, f.remaining);
  const moved = moveCircle(world, h, f.dirX * step, f.dirY * step, f.kind === 'leap');
  f.remaining -= step;
  if (f.remaining <= 1e-4 || moved < step * 0.3) endForced(world, h);
}

function endForced(world: World, h: HeroState): void {
  const f = h.forced;
  h.forced = null;
  // Si terminó sobre agua (gancho/salto), lo sacamos al lugar libre más cercano.
  if (tileAtPos(world.map, h.x, h.y) === Tile.Water) {
    const p = findFreeSpotNear(world, h.x, h.y, h.radius);
    h.x = p.x;
    h.y = p.y;
  }
  if (f && f.kind === 'leap' && f.leap) onLeapLanded(world, h, f.leap, f.slot);
}

/** Munición, enfriamientos, regeneración, DoT y reaparición. */
export function updateHeroTimers(world: World, h: HeroState): void {
  const now = world.time;
  const dt = world.dt;
  const def = getHeroDef(h.defId);

  if (!h.alive) return;

  pruneStatuses(h, now);
  processDots(world, h);
  if (!h.alive) return;

  if (h.channel && h.statuses.some((s) => s.type === 'stun' && s.until > now)) interruptChannel(world, h);

  // Munición: se recarga de a una, más rápido con velocidad de ataque o auras.
  if (h.ammo < h.maxAmmo) {
    const mult = attackSpeedMultiplier(h, now) * reloadAuraMultiplier(world, h);
    h.ammo = Math.min(h.maxAmmo, h.ammo + (dt * mult) / def.reload);
  }
  if (h.attackLock > 0) h.attackLock = Math.max(0, h.attackLock - dt);
  if (h.gadgetCd > 0) h.gadgetCd = Math.max(0, h.gadgetCd - dt);

  // Regeneración fuera de combate (los muñecos se resetean completos).
  if (h.isDummy) {
    if (h.hp < h.maxHp && now - h.lastCombatAt >= DUMMY_RESET_TIME) healHero(world, h, h.maxHp);
  } else if (h.hp < h.maxHp) {
    if (now - h.lastCombatAt < REGEN_DELAY) {
      h.nextRegenAt = h.lastCombatAt + REGEN_DELAY;
    } else if (now + 1e-9 >= h.nextRegenAt) {
      healHero(world, h, h.maxHp * REGEN_FRACTION);
      h.nextRegenAt = now + REGEN_INTERVAL;
    }
  }
}

export function respawnHero(world: World, h: HeroState): void {
  const now = world.time;
  const spot = findFreeSpotNear(world, h.spawnX, h.spawnY, h.radius);
  h.alive = true;
  h.hp = h.maxHp;
  h.x = spot.x;
  h.y = spot.y;
  h.prevX = spot.x;
  h.prevY = spot.y;
  h.vx = 0;
  h.vy = 0;
  h.ammo = h.maxAmmo;
  h.attackLock = 0;
  h.statuses = [];
  h.forced = null;
  h.channel = null;
  h.chain = null;
  h.lastCombatAt = -999;
  h.revealedUntil = 0;
  h.spawnProtectedUntil = now + SPAWN_PROTECTION;
  h.facing = h.team === 0 ? -Math.PI / 2 : Math.PI / 2;
  world.events.push({ t: 'respawn', id: h.id, x: h.x, y: h.y });
}
