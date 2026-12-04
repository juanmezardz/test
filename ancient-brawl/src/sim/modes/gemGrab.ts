// Modo Atrapagemas (3v3):
//  - Cada GEM_SPAWN_INTERVAL s sale una gema de la mina central.
//  - Pasar por encima de una gema la recoge. Al morir, el héroe suelta todas
//    sus gemas alrededor.
//  - Si un equipo junta GEMS_TO_WIN o más y tiene más que el rival, empieza
//    una cuenta regresiva de GEM_COUNTDOWN s: si la mantiene, gana. Si pierde
//    la ventaja, la cuenta se cancela.
//  - Si se acaba el tiempo sin cuenta regresiva activa, gana el equipo con
//    más gemas (o empate). Con una cuenta activa se juega "tiempo extra"
//    hasta que termine o se cancele.

import {
  GEM_COUNTDOWN,
  GEM_PICKUP_RADIUS,
  GEM_SPAWN_INTERVAL,
  GEMS_TO_WIN,
  MAX_GEMS_ON_FLOOR,
} from '../constants';
import { newId } from '../entities';
import { findFreeSpotNear, isFreeSpot, moveCircle } from '../physics';
import { rand, randRange } from '../rng';
import type { GemState, HeroState, TeamId, World } from '../types';

/** Radio físico de una gema (para chocar con muros). */
export const GEM_RADIUS = 0.2;
/** Frenado de las gemas que salen disparadas (1/s). */
const GEM_FRICTION = 4.5;
/** Momento de la primera gema. */
export const FIRST_GEM_AT = 4;

function spawnGem(world: World, x: number, y: number, angle: number, speed: number, pickDelay: number): GemState {
  const spot = isFreeSpot(world, x, y, GEM_RADIUS) ? { x, y } : findFreeSpotNear(world, x, y, GEM_RADIUS);
  const g: GemState = {
    id: newId(world),
    x: spot.x,
    y: spot.y,
    prevX: spot.x,
    prevY: spot.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    pickableAt: world.time + pickDelay,
    dead: false,
  };
  world.gems.push(g);
  return g;
}

function moveGem(world: World, g: GemState): void {
  if (g.vx === 0 && g.vy === 0) return;
  const dt = world.dt;
  const dx = g.vx * dt;
  const dy = g.vy * dt;
  const c = { x: g.x, y: g.y, radius: GEM_RADIUS };
  moveCircle(world, c, dx, dy);
  // Si chocó contra algo, rebota un poco en ese eje.
  if (Math.abs(c.x - g.x) < Math.abs(dx) * 0.5) g.vx *= -0.35;
  if (Math.abs(c.y - g.y) < Math.abs(dy) * 0.5) g.vy *= -0.35;
  g.x = c.x;
  g.y = c.y;
  const k = Math.exp(-GEM_FRICTION * dt);
  g.vx *= k;
  g.vy *= k;
  if (g.vx * g.vx + g.vy * g.vy < 0.01) {
    g.vx = 0;
    g.vy = 0;
  }
}

function endMatch(world: World, winner: TeamId | -1): void {
  const m = world.mode;
  if (m.ended) return;
  m.winner = winner;
  m.ended = true;
  m.endedAt = world.time;
  world.events.push({ t: 'end', winner });
}

export function updateGemGrab(world: World): void {
  const m = world.mode;
  if (m.ended) return;
  const now = world.time;
  const mine = world.map.gemMine;

  // 1) Nueva gema en la mina.
  if (now >= m.nextGemAt) {
    m.nextGemAt += GEM_SPAWN_INTERVAL;
    if (world.gems.length < MAX_GEMS_ON_FLOOR) {
      const g = spawnGem(world, mine.x, mine.y, rand(world.rng) * Math.PI * 2, randRange(world.rng, 2.2, 3.6), 0.3);
      m.gemsSpawned++;
      world.events.push({ t: 'gem', kind: 'spawn', x: g.x, y: g.y, id: g.id });
    }
  }

  // 2) Física simple de las gemas sueltas.
  for (const g of world.gems) if (!g.dead) moveGem(world, g);

  // 3) Recoger gemas al pasar por encima.
  for (const g of world.gems) {
    if (g.dead || now < g.pickableAt) continue;
    for (const h of world.heroes) {
      if (!h.alive || h.isDummy) continue;
      const r = h.radius + GEM_PICKUP_RADIUS;
      const dx = h.x - g.x;
      const dy = h.y - g.y;
      if (dx * dx + dy * dy > r * r) continue;
      h.gems++;
      h.gemsPicked++;
      g.dead = true;
      world.events.push({ t: 'gem', kind: 'pickup', x: g.x, y: g.y, id: h.id });
      break;
    }
  }

  // 4) Totales por equipo y cuenta regresiva.
  const totals: [number, number] = [0, 0];
  for (const h of world.heroes) totals[h.team] += h.gems;
  m.teamGems = totals;
  const leader: TeamId | -1 =
    totals[0] >= GEMS_TO_WIN && totals[0] > totals[1] ? 0 : totals[1] >= GEMS_TO_WIN && totals[1] > totals[0] ? 1 : -1;
  if (leader !== m.countdownTeam) {
    m.countdownTeam = leader;
    m.countdownEndsAt = leader === -1 ? 0 : now + GEM_COUNTDOWN;
    world.events.push({ t: 'countdown', team: leader });
  }

  // 5) Tiempo y fin de la partida.
  m.timeLeft = Math.max(0, m.duration - now);
  if (m.countdownTeam !== -1) {
    if (now >= m.countdownEndsAt) endMatch(world, m.countdownTeam);
  } else if (m.timeLeft <= 0) {
    endMatch(world, totals[0] > totals[1] ? 0 : totals[1] > totals[0] ? 1 : -1);
  }
}

/** Al morir, el héroe suelta sus gemas a su alrededor. */
export function dropGems(world: World, h: HeroState): void {
  const n = h.gems;
  if (n <= 0) return;
  h.gems = 0;
  const base = rand(world.rng) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = base + (i / n) * Math.PI * 2 + randRange(world.rng, -0.3, 0.3);
    spawnGem(world, h.x, h.y, a, randRange(world.rng, 2.5, 4.5), 0.5);
  }
  world.events.push({ t: 'gem', kind: 'drop', x: h.x, y: h.y, id: h.id });
}
