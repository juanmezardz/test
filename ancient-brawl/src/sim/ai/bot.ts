// IA de bots: una máquina de estados simple que produce el MISMO PlayerInput
// que genera el jugador (moverse, apuntar y lanzar). Así, en un futuro
// servidor los bots corren igual que un jugador conectado.
//
// Estados (qué hace con las piernas):
//   roam     ir a su carril cerca de la mina y esperar
//   collect  ir a recoger una gema
//   fight    pelear con un enemigo manteniendo su distancia ideal
//   retreat  volver a su base a curarse (o a cuidar sus gemas)
//   escort   proteger al compañero que lleva muchas gemas
//   hunt     perseguir al portador enemigo cuando el rival va ganando
// En cualquier estado, la capa de combate (las manos) dispara al mejor
// objetivo a tiro y decide si usar la súper o el gadget (ver tactics.ts).

import { effectiveReach } from '../abilities/common';
import type { HeroDef, Slot } from '../defs';
import { findHero } from '../entities';
import { getHeroDef } from '../heroDefs';
import type { PlayerInput } from '../input';
import type { CastCommand } from '../input';
import type { Vec2 } from '../math';
import { clamp } from '../math';
import { findFreeSpotNear, isFreeSpot } from '../physics';
import type { RngState } from '../rng';
import { chance, createRng, randNormal, randRange } from '../rng';
import { canAct, canMove, isInvulnerable } from '../status';
import type { GemState, HeroState, World } from '../types';
import { canWalk, findPath } from './nav';
import type { AbilityChoice, AiContext, AiEnemy } from './tactics';
import { evaluateAbility, lineOfFire } from './tactics';
import { BOT_TUNING as T } from './tuning';

export type BotState = 'roam' | 'collect' | 'fight' | 'retreat' | 'escort' | 'hunt';

/** Zona peligrosa que el bot intenta no pisar. */
interface Danger {
  x: number;
  y: number;
  r: number;
  w: number;
}

/** Memoria y planes de un bot. NO es parte del estado del mundo. */
export interface BotBrain {
  heroId: number;
  rng: RngState;
  state: BotState;
  stateSince: number;
  nextThinkAt: number;
  /** Enemigo en el que se concentra (-1 = ninguno). */
  focusId: number;
  /** Aliado al que escolta o enemigo al que caza. */
  partnerId: number;
  /** id enemigo -> momento desde el que puede reaccionar al verlo. */
  reactAt: Map<number, number>;
  /** Última posición vista de cada enemigo. */
  lastSeen: Map<number, { x: number; y: number; t: number }>;
  /** Decisión (esquivar o no) ya tomada para cada proyectil/zona. */
  dodgeRolls: Map<number, boolean>;
  // --- movimiento ---
  usePath: boolean;
  goalX: number;
  goalY: number;
  arrive: number;
  path: Vec2[];
  pathGoalX: number;
  pathGoalY: number;
  pathAt: number;
  desiredX: number;
  desiredY: number;
  moveX: number;
  moveY: number;
  strafeSign: number;
  strafeFlipAt: number;
  dodgeX: number;
  dodgeY: number;
  dodgeUntil: number;
  jiggleX: number;
  jiggleY: number;
  jiggleUntil: number;
  stuckX: number;
  stuckY: number;
  stuckAt: number;
  dangers: Danger[];
  roamX: number;
  roamY: number;
  roamUntil: number;
  /** Desplazamiento horizontal de su carril respecto a la mina. */
  lane: number;
  // --- combate ---
  aimX: number;
  aimY: number;
  hasAim: boolean;
  nextShotAt: number;
  superReadySince: number;
  pendingCast: CastCommand | null;
}

function createBrain(world: World, h: HeroState, lane: number): BotBrain {
  return {
    heroId: h.id,
    rng: createRng((world.config.seed ^ Math.imul(h.id + 1, 0x9e3779b1)) >>> 0),
    state: 'roam',
    stateSince: 0,
    nextThinkAt: 0,
    focusId: -1,
    partnerId: -1,
    reactAt: new Map(),
    lastSeen: new Map(),
    dodgeRolls: new Map(),
    usePath: true,
    goalX: h.x,
    goalY: h.y,
    arrive: 0.5,
    path: [],
    pathGoalX: -99,
    pathGoalY: -99,
    pathAt: -99,
    desiredX: 0,
    desiredY: 0,
    moveX: 0,
    moveY: 0,
    strafeSign: 1,
    strafeFlipAt: 0,
    dodgeX: 0,
    dodgeY: 0,
    dodgeUntil: 0,
    jiggleX: 0,
    jiggleY: 0,
    jiggleUntil: 0,
    stuckX: h.x,
    stuckY: h.y,
    stuckAt: 1,
    dangers: [],
    roamX: h.x,
    roamY: h.y,
    roamUntil: 0,
    lane,
    aimX: 0,
    aimY: -1,
    hasAim: false,
    nextShotAt: 0,
    superReadySince: -1,
    pendingCast: null,
  };
}

/** Crea un cerebro para cada héroe bot del mundo (repartidos en carriles). */
export function createBots(world: World): BotBrain[] {
  const brains: BotBrain[] = [];
  for (const team of [0, 1] as const) {
    const members = world.heroes.filter((h) => h.team === team && !h.isDummy);
    const hasHuman = members.some((h) => !h.isBot);
    // Con un humano en el equipo, él suele ir al centro: los bots van a los lados.
    const lanes = hasHuman ? [-7, 7, 0, -3, 3] : [0, -7, 7, -3, 3];
    let i = 0;
    for (const h of members) if (h.isBot) brains.push(createBrain(world, h, lanes[i++ % lanes.length]));
  }
  return brains;
}

/** Calcula la entrada de este tick para cada bot. */
export function updateBots(world: World, brains: readonly BotBrain[], inputs: Map<number, PlayerInput>): void {
  for (const b of brains) {
    const h = findHero(world, b.heroId);
    if (h) inputs.set(h.id, botInput(world, h, b));
  }
}

export function botInput(world: World, h: HeroState, b: BotBrain): PlayerInput {
  const input: PlayerInput = { moveX: 0, moveY: 0, aimX: b.aimX, aimY: b.aimY, hasAim: false, cast: null };
  const now = world.time;
  if (!h.alive) {
    b.path = [];
    b.pathAt = -99;
    b.focusId = -1;
    b.pendingCast = null;
    b.reactAt.clear();
    setState(b, 'roam', now);
    b.roamUntil = 0;
    return input;
  }
  if (now >= b.nextThinkAt) {
    think(world, h, b);
    b.nextThinkAt = now + randRange(b.rng, T.thinkInterval[0], T.thinkInterval[1]);
  }
  steerTick(world, h, b);
  input.moveX = b.moveX;
  input.moveY = b.moveY;
  input.aimX = b.aimX;
  input.aimY = b.aimY;
  input.hasAim = b.hasAim;
  if (b.pendingCast) {
    input.cast = b.pendingCast;
    b.pendingCast = null;
  }
  return input;
}

function setState(b: BotBrain, s: BotState, now: number): void {
  if (b.state === s) return;
  b.state = s;
  b.stateSince = now;
}

// ---------------------------------------------------------------------------
// Pensar: percibir, elegir estado, planear movimiento y combate.
// ---------------------------------------------------------------------------

function think(world: World, h: HeroState, b: BotBrain): void {
  const def = getHeroDef(h.defId);
  perceive(world, h, b);
  const ctx = buildContext(world, h, b);
  checkStuck(world, h, b);
  collectDangers(world, h, b);
  chooseState(world, h, b, def, ctx);
  ctx.retreating = b.state === 'retreat';
  ctx.focusId = b.focusId;
  planMovement(world, h, b, def, ctx);
  planDodge(world, h, b);
  combat(world, h, b, def, ctx);
}

function perceive(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  for (const e of world.heroes) {
    if (e.team === h.team) continue;
    if (e.alive && e.visibleTo[h.team]) {
      if (!b.reactAt.has(e.id)) b.reactAt.set(e.id, now + randRange(b.rng, T.reaction[0], T.reaction[1]));
      b.lastSeen.set(e.id, { x: e.x, y: e.y, t: now });
    } else {
      b.reactAt.delete(e.id);
      if (!e.alive) b.lastSeen.delete(e.id);
    }
  }
  if (b.dodgeRolls.size > 64) b.dodgeRolls.clear();
}

function buildContext(world: World, h: HeroState, b: BotBrain): AiContext {
  const now = world.time;
  const visible: AiEnemy[] = [];
  const enemies: AiEnemy[] = [];
  for (const e of world.heroes) {
    if (e.team === h.team || !e.alive || !e.visibleTo[h.team]) continue;
    const item = { h: e, dist: Math.hypot(e.x - h.x, e.y - h.y) };
    visible.push(item);
    if ((b.reactAt.get(e.id) ?? Infinity) <= now) enemies.push(item);
  }
  return {
    world,
    me: h,
    rng: b.rng,
    enemies,
    visible,
    focusId: b.focusId,
    retreating: b.state === 'retreat',
    lead: randRange(b.rng, T.lead[0], T.lead[1]),
  };
}

/** Elige al enemigo en el que concentrarse (cerca, herido, con gemas). */
function pickFocus(world: World, b: BotBrain, ctx: AiContext, hunting: boolean): AiEnemy | null {
  const now = world.time;
  let best: AiEnemy | null = null;
  let bestScore = Infinity;
  for (const e of ctx.enemies) {
    let s = e.dist + (e.h.hp / e.h.maxHp) * 2.5 - Math.min(e.h.gems, 6) * (hunting ? 1.2 : 0.45);
    if (e.h.id === b.focusId) s -= 1.5;
    if (isInvulnerable(e.h, now)) s += 4;
    if (s < bestScore) {
      bestScore = s;
      best = e;
    }
  }
  return best;
}

/** Gema que le toca recoger: la más cercana de la que es el compañero más próximo. */
function assignedGem(world: World, h: HeroState): { g: GemState; dist: number } | null {
  const now = world.time;
  let best: GemState | null = null;
  let bestD = Infinity;
  for (const g of world.gems) {
    if (g.dead || g.pickableAt - now > 0.6) continue;
    const d = Math.hypot(g.x - h.x, g.y - h.y);
    if (d >= bestD) continue;
    let mine = true;
    for (const a of world.heroes) {
      if (a === h || !a.alive || a.team !== h.team) continue;
      const da = Math.hypot(g.x - a.x, g.y - a.y);
      // Otro bot más cerca se la lleva; el jugador sólo si está muy cerca.
      if (a.isBot ? da < d - 0.5 : da < Math.min(d, 3)) {
        mine = false;
        break;
      }
    }
    if (mine || d < 2.5) {
      best = g;
      bestD = d;
    }
  }
  return best ? { g: best, dist: bestD } : null;
}

function chooseState(world: World, h: HeroState, b: BotBrain, def: HeroDef, ctx: AiContext): void {
  const now = world.time;
  const m = world.mode;
  const gemMode = m.kind === 'gemGrab';
  const hp = h.hp / h.maxHp;
  const ourCd = gemMode && m.countdownTeam === h.team;
  const theirCd = gemMode && m.countdownTeam !== -1 && m.countdownTeam !== h.team;
  const enemyGems = m.teamGems[1 - h.team];
  const ourGems = m.teamGems[h.team];
  const nearest = ctx.visible.reduce((d, e) => Math.min(d, e.dist), Infinity);
  const basicReach = effectiveReach(def.basic);
  const retreatHp = def.ai.retreatHp + (h.gems >= 3 ? 0.15 : 0);
  const inCombat = now - h.lastCombatAt < 1.5;

  // 1) Retirada: poca vida, o cuidar las gemas de la cuenta regresiva.
  const guardGems = ourCd && h.gems > 0;
  if (b.state === 'retreat') {
    const recovered = hp >= 0.9 || (hp >= retreatHp + 0.3 && nearest > 9);
    if (guardGems || !recovered) return;
  }
  if (guardGems || (hp < retreatHp && (nearest < 9 || inCombat))) {
    setState(b, 'retreat', now);
    const f = pickFocus(world, b, ctx, false);
    b.focusId = f ? f.h.id : -1;
    return;
  }

  const gem = gemMode ? assignedGem(world, h) : null;

  // 2) Gema muy cerca: la agarra al pasar (sigue disparando mientras).
  if (gem && gem.dist < 3.5 && !(nearest < 2.5 && hp < 0.5)) {
    setState(b, 'collect', now);
    const f = pickFocus(world, b, ctx, false);
    b.focusId = f ? f.h.id : -1;
    return;
  }

  // 3) El rival va ganando: cazar a su portador.
  if (gemMode && (theirCd || (enemyGems >= 7 && enemyGems > ourGems))) {
    let carrier: HeroState | null = null;
    for (const e of world.heroes) {
      if (e.team === h.team || !e.alive || e.gems === 0) continue;
      const seen = b.lastSeen.get(e.id);
      if (!seen || now - seen.t > 5) continue;
      if (!carrier || e.gems > carrier.gems) carrier = e;
    }
    if (carrier) {
      setState(b, 'hunt', now);
      b.partnerId = carrier.id;
      const f = pickFocus(world, b, ctx, true);
      b.focusId = f ? f.h.id : carrier.id;
      return;
    }
  }

  // 4) Pelear con un enemigo cercano.
  const carrying = h.gems >= 4;
  const engage = carrying ? basicReach + 0.5 : Math.max(def.ai.idealRange + 2, basicReach + 1) + def.ai.aggression * 3;
  const focus = pickFocus(world, b, ctx, false);
  if (focus && focus.dist <= engage + (b.state === 'fight' && b.focusId === focus.h.id ? 3 : 0)) {
    setState(b, 'fight', now);
    b.focusId = focus.h.id;
    return;
  }
  // Seguir persiguiendo un ratito a quien se escondió.
  if (b.state === 'fight' && b.focusId >= 0 && !carrying) {
    const seen = b.lastSeen.get(b.focusId);
    if (seen && now - seen.t < 1.5) return;
  }
  b.focusId = focus ? focus.h.id : -1;

  // 5) Ir por una gema más lejana.
  if (gem && gem.dist < 18) {
    setState(b, 'collect', now);
    return;
  }

  // 6) Escoltar al compañero con muchas gemas.
  if (gemMode) {
    let carrier: HeroState | null = null;
    for (const a of world.heroes) {
      if (a === h || a.team !== h.team || !a.alive) continue;
      if ((a.gems >= 3 || (ourCd && a.gems > 0)) && (!carrier || a.gems > carrier.gems)) carrier = a;
    }
    if (carrier) {
      setState(b, 'escort', now);
      b.partnerId = carrier.id;
      return;
    }
  }

  // 7) Ir a su carril.
  setState(b, 'roam', now);
}

// ---------------------------------------------------------------------------
// Movimiento
// ---------------------------------------------------------------------------

function setGoal(b: BotBrain, x: number, y: number, arrive: number): void {
  b.usePath = true;
  b.goalX = x;
  b.goalY = y;
  b.arrive = arrive;
}

function setDirect(b: BotBrain, dx: number, dy: number): void {
  b.usePath = false;
  b.desiredX = dx;
  b.desiredY = dy;
}

function planMovement(world: World, h: HeroState, b: BotBrain, def: HeroDef, ctx: AiContext): void {
  const now = world.time;
  const mine = world.map.gemMine;
  const side = h.team === 0 ? 1 : -1;
  const focus = ctx.enemies.find((e) => e.h.id === b.focusId) ?? null;

  switch (b.state) {
    case 'retreat': {
      const d = Math.hypot(h.spawnX - h.x, h.spawnY - h.y);
      if (d > 1.5) setGoal(b, h.spawnX, h.spawnY - side * 0.5, 1.2);
      else wander(world, h, b, h.spawnX, h.spawnY - side * 1.5, 1.2);
      break;
    }
    case 'collect': {
      const gem = assignedGem(world, h);
      if (gem) setGoal(b, gem.g.x, gem.g.y, 0.05);
      break;
    }
    case 'fight': {
      if (focus) combatMove(world, h, b, def, focus.h);
      else {
        const seen = b.lastSeen.get(b.focusId);
        if (seen) setGoal(b, seen.x, seen.y, 0.8);
      }
      break;
    }
    case 'hunt': {
      const carrier = findHero(world, b.partnerId);
      const engage = Math.max(def.ai.idealRange + 2, effectiveReach(def.basic) + 1) + 2;
      if (focus && focus.dist <= engage) combatMove(world, h, b, def, focus.h);
      else if (carrier && carrier.visibleTo[h.team]) setGoal(b, carrier.x, carrier.y, def.ai.idealRange);
      else {
        const seen = b.lastSeen.get(b.partnerId);
        if (seen) setGoal(b, seen.x, seen.y, 1);
      }
      break;
    }
    case 'escort': {
      const c = findHero(world, b.partnerId);
      if (!c || !c.alive) break;
      // Ponerse entre el portador y la amenaza más cercana.
      let tx = mine.x;
      let ty = mine.y;
      let best = Infinity;
      for (const e of ctx.visible) {
        const d = Math.hypot(e.h.x - c.x, e.h.y - c.y);
        if (d < best) {
          best = d;
          tx = e.h.x;
          ty = e.h.y;
        }
      }
      const l = Math.hypot(tx - c.x, ty - c.y) || 1;
      const gx = c.x + ((tx - c.x) / l) * 2;
      const gy = c.y + ((ty - c.y) / l) * 2;
      if (focus && focus.dist < def.ai.idealRange + 2) combatMove(world, h, b, def, focus.h);
      else setGoal(b, gx, gy, 1.2);
      break;
    }
    case 'roam': {
      if (now >= b.roamUntil) {
        const ranged = def.ai.idealRange >= 4;
        const back = (ranged ? 4 : 2) + (h.gems >= 3 ? 4 : 0);
        const x = clamp(mine.x + b.lane + randRange(b.rng, -1.5, 1.5), 1.5, world.map.width - 1.5);
        const y = clamp(mine.y + side * (back + randRange(b.rng, -1, 1.5)), 1.5, world.map.height - 1.5);
        const p = findFreeSpotNear(world, x, y, h.radius);
        b.roamX = p.x;
        b.roamY = p.y;
        b.roamUntil = now + randRange(b.rng, 2.5, 5);
      }
      if (focus) {
        // Hay alguien a la vista pero lejos: avanzar un poco hacia él.
        setGoal(b, (b.roamX * 2 + focus.h.x) / 3, (b.roamY * 2 + focus.h.y) / 3, 0.8);
      } else setGoal(b, b.roamX, b.roamY, 0.6);
      break;
    }
  }
  // Mirar al objetivo (sólo estético; el disparo lleva su propio apuntado).
  if (focus) {
    b.aimX = focus.h.x - h.x;
    b.aimY = focus.h.y - h.y;
    b.hasAim = true;
  } else b.hasAim = false;

  if (b.usePath) updatePath(world, h, b);
}

/** Moverse para pelear: acercarse, alejarse o moverse de lado. */
function combatMove(world: World, h: HeroState, b: BotBrain, def: HeroDef, t: HeroState): void {
  const now = world.time;
  const ideal = def.ai.idealRange;
  const dx = t.x - h.x;
  const dy = t.y - h.y;
  const dist = Math.hypot(dx, dy) || 0.001;
  const ux = dx / dist;
  const uy = dy / dist;
  if (!lineOfFire(world, h.x, h.y, t.x, t.y)) {
    // Sin línea de tiro: rodear el obstáculo por el camino más corto.
    setGoal(b, t.x, t.y, Math.min(ideal, 2));
    return;
  }
  let mx = 0;
  let my = 0;
  if (dist > ideal + 0.6) {
    if (!canWalk(world, h.x, h.y, t.x, t.y, h.radius * 0.9)) {
      setGoal(b, t.x, t.y, ideal);
      return;
    }
    mx = ux;
    my = uy;
  } else if (dist < ideal - 0.9 && ideal >= 3) {
    mx = -ux;
    my = -uy;
  }
  if (now >= b.strafeFlipAt) {
    b.strafeSign = chance(b.rng, 0.5) ? 1 : -1;
    b.strafeFlipAt = now + randRange(b.rng, 0.45, 1.3);
  }
  const strafe = ideal >= 3 ? 0.9 : 0.4;
  mx += -uy * b.strafeSign * strafe;
  my += ux * b.strafeSign * strafe;
  const radial = clamp((dist - ideal) * 0.4, -0.6, 0.6);
  mx += ux * radial;
  my += uy * radial;
  setDirect(b, mx, my);
}

/** Pequeños paseos alrededor de un punto (para no quedarse congelado). */
function wander(world: World, h: HeroState, b: BotBrain, x: number, y: number, r: number): void {
  if (world.time >= b.roamUntil || Math.hypot(b.roamX - x, b.roamY - y) > r * 2) {
    const p = findFreeSpotNear(world, x + randRange(b.rng, -r, r), y + randRange(b.rng, -r, r), h.radius);
    b.roamX = p.x;
    b.roamY = p.y;
    b.roamUntil = world.time + randRange(b.rng, 1, 2.5);
  }
  setGoal(b, b.roamX, b.roamY, 0.4);
}

function updatePath(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  const moved = Math.hypot(b.goalX - b.pathGoalX, b.goalY - b.pathGoalY) > 1.2;
  if (b.path.length === 0 || moved || now - b.pathAt > 1.5) {
    if (canWalk(world, h.x, h.y, b.goalX, b.goalY, h.radius * 0.9)) b.path = [{ x: b.goalX, y: b.goalY }];
    else b.path = findPath(world, h.x, h.y, b.goalX, b.goalY) ?? [];
    b.pathGoalX = b.goalX;
    b.pathGoalY = b.goalY;
    b.pathAt = now;
  }
  // Suavizado: saltar puntos intermedios si se puede ir directo al siguiente.
  while (b.path.length >= 2 && canWalk(world, h.x, h.y, b.path[1].x, b.path[1].y, h.radius * 0.9)) b.path.shift();
}

function checkStuck(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  if (now < b.stuckAt) return;
  const moved = Math.hypot(h.x - b.stuckX, h.y - b.stuckY);
  const wanted = Math.abs(b.moveX) + Math.abs(b.moveY) > 0.1;
  if (wanted && b.usePath && moved < 0.3 && canMove(h, now)) {
    // Atascado: recalcular camino y dar un pasito al azar.
    b.path = [];
    b.pathAt = -99;
    const a = randRange(b.rng, 0, Math.PI * 2);
    b.jiggleX = Math.cos(a);
    b.jiggleY = Math.sin(a);
    b.jiggleUntil = now + 0.35;
  }
  b.stuckX = h.x;
  b.stuckY = h.y;
  b.stuckAt = now + 0.8;
}

/** Zonas a evitar: áreas enemigas por explotar o activas, y canalizaciones. */
function collectDangers(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  b.dangers.length = 0;
  for (const z of world.zones) {
    if (z.dead || z.team === h.team) continue;
    const pending = !z.triggered && z.triggerAt > now;
    if (pending) {
      if (rollDodge(b, z.id)) b.dangers.push({ x: z.x, y: z.y, r: z.radius + h.radius + 0.15, w: 2.2 });
    } else if (z.endsAt > now && (z.tickDamage > 0 || z.effects.length > 0)) {
      b.dangers.push({ x: z.x, y: z.y, r: z.radius + h.radius * 0.5, w: 0.9 });
    }
  }
  for (const e of world.heroes) {
    if (e.team === h.team || !e.alive || !e.channel) continue;
    const c = e.channel.def;
    if (!c.lockTarget && c.radius) b.dangers.push({ x: e.x, y: e.y, r: c.radius * 0.85, w: 1.2 });
  }
  for (const bm of world.beams) {
    if (bm.dead || bm.fired || bm.team === h.team || bm.targetId >= 0) continue;
    if (!rollDodge(b, bm.id)) continue;
    const len = Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1);
    const n = Math.max(1, Math.ceil(len / 0.8));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.dangers.push({ x: bm.x1 + (bm.x2 - bm.x1) * t, y: bm.y1 + (bm.y2 - bm.y1) * t, r: bm.width / 2 + h.radius + 0.1, w: 2 });
    }
  }
}

function rollDodge(b: BotBrain, id: number): boolean {
  let r = b.dodgeRolls.get(id);
  if (r === undefined) {
    r = chance(b.rng, T.dodgeChance);
    b.dodgeRolls.set(id, r);
  }
  return r;
}

/** Esquivar proyectiles que vienen directo hacia él (no siempre lo logra). */
function planDodge(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  if (now < b.dodgeUntil) return;
  for (const p of world.projectiles) {
    if (p.dead || p.team === h.team || p.returning) continue;
    const vx = p.dirX * p.speed;
    const vy = p.dirY * p.speed;
    const rx = h.x - p.x;
    const ry = h.y - p.y;
    const v2 = vx * vx + vy * vy;
    if (v2 < 1e-6) continue;
    const tHit = (rx * vx + ry * vy) / v2;
    if (tHit < 0 || tHit > 0.6) continue;
    const cx = rx - vx * tHit;
    const cy = ry - vy * tHit;
    if (Math.hypot(cx, cy) > h.radius + p.radius + 0.3) continue;
    if (!rollDodge(b, p.id)) continue;
    const vl = Math.sqrt(v2);
    let px = -vy / vl;
    let py = vx / vl;
    if (px * cx + py * cy < 0) {
      px = -px;
      py = -py;
    }
    b.dodgeX = px;
    b.dodgeY = py;
    b.dodgeUntil = now + 0.3;
    return;
  }
}

/** Cada tick: seguir el camino o la dirección deseada, esquivando obstáculos. */
function steerTick(world: World, h: HeroState, b: BotBrain): void {
  const now = world.time;
  let dx = 0;
  let dy = 0;
  if (b.usePath) {
    while (b.path.length > 0) {
      const w = b.path[0];
      const last = b.path.length === 1;
      if (Math.hypot(w.x - h.x, w.y - h.y) < (last ? Math.max(0.12, b.arrive) : 0.35)) b.path.shift();
      else break;
    }
    if (b.path.length > 0) {
      dx = b.path[0].x - h.x;
      dy = b.path[0].y - h.y;
    }
  } else {
    dx = b.desiredX;
    dy = b.desiredY;
  }
  let l = Math.hypot(dx, dy);
  if (l > 1) {
    dx /= l;
    dy /= l;
  }
  // Separarse un poco de los aliados para no amontonarse.
  for (const a of world.heroes) {
    if (a === h || !a.alive || a.team !== h.team) continue;
    const ax = h.x - a.x;
    const ay = h.y - a.y;
    const d = Math.hypot(ax, ay);
    if (d > 0.01 && d < 1.2) {
      const k = ((1.2 - d) / 1.2) * 0.6;
      dx += (ax / d) * k;
      dy += (ay / d) * k;
    }
  }
  if (now < b.dodgeUntil) {
    dx = dx * 0.3 + b.dodgeX;
    dy = dy * 0.3 + b.dodgeY;
  }
  if (now < b.jiggleUntil) {
    dx = b.jiggleX;
    dy = b.jiggleY;
  }
  l = Math.hypot(dx, dy);
  if (l < 0.08) {
    b.moveX = 0;
    b.moveY = 0;
    return;
  }
  const [sx, sy] = steer(world, h, b, dx / l, dy / l);
  b.moveX = sx;
  b.moveY = sy;
}

function dangerAt(b: BotBrain, x: number, y: number): number {
  let p = 0;
  for (const d of b.dangers) if ((x - d.x) ** 2 + (y - d.y) ** 2 < d.r * d.r) p += d.w;
  return p;
}

/** Elige, entre 16 direcciones + la deseada, la más alineada que esté libre y segura. */
function steer(world: World, h: HeroState, b: BotBrain, dx: number, dy: number): [number, number] {
  const r = h.radius * 0.92;
  const score = (cx: number, cy: number) => {
    let s = cx * dx + cy * dy;
    const px = h.x + cx * 0.55;
    const py = h.y + cy * 0.55;
    if (!isFreeSpot(world, px, py, r)) s -= 3;
    else if (!isFreeSpot(world, h.x + cx * 1.1, h.y + cy * 1.1, r)) s -= 0.35;
    if (b.dangers.length) s -= dangerAt(b, px, py);
    return s;
  };
  let bestX = dx;
  let bestY = dy;
  let best = score(dx, dy) + 0.05;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const s = score(cx, cy);
    if (s > best) {
      best = s;
      bestX = cx;
      bestY = cy;
    }
  }
  return [bestX, bestY];
}

// ---------------------------------------------------------------------------
// Combate
// ---------------------------------------------------------------------------

function combat(world: World, h: HeroState, b: BotBrain, def: HeroDef, ctx: AiContext): void {
  const now = world.time;
  if (b.pendingCast || !canAct(h, now)) return;

  if (h.superCharge >= 1) {
    if (b.superReadySince < 0) b.superReadySince = now;
    const c = evaluateAbility(ctx, def.super, 'super');
    const patience = Math.max(0.45, 1 - (now - b.superReadySince) / T.superPatience);
    if (c && c.score >= T.superThreshold * patience) {
      queueCast(world, b, 'super', c);
      b.superReadySince = -1;
      return;
    }
  } else b.superReadySince = -1;

  if (h.gadgetCd <= 0) {
    const c = evaluateAbility(ctx, def.gadget, 'gadget');
    if (c && c.score >= T.gadgetThreshold) {
      queueCast(world, b, 'gadget', c);
      return;
    }
  }

  if (h.ammo >= 1 && h.attackLock <= 0 && now >= b.nextShotAt) {
    const c = evaluateAbility(ctx, def.basic, 'basic');
    if (c && c.score > 0.01) {
      queueCast(world, b, 'basic', c);
      const full = h.ammo >= h.maxAmmo - 0.05;
      b.nextShotAt = now + randRange(b.rng, T.shotGap[0], T.shotGap[1]) * (full ? 0.5 : 1);
    }
  }
}

/** Encola el lanzamiento con un poco de error de puntería. */
function queueCast(world: World, b: BotBrain, slot: Slot, c: AbilityChoice): void {
  const target = findHero(world, c.targetId);
  const moving = target ? Math.hypot(target.vx, target.vy) > 1.5 : false;
  const sigma = T.aimNoise + (moving ? T.aimNoiseMoving : 0);
  const d = Math.hypot(c.aimX, c.aimY) || 1;
  const ang = Math.atan2(c.aimY, c.aimX) + randNormal(b.rng) * sigma;
  const dist = c.point ? Math.max(0.3, d + randNormal(b.rng) * 0.3 * Math.min(1, d / 6)) : d;
  const ax = Math.cos(ang) * dist;
  const ay = Math.sin(ang) * dist;
  b.pendingCast = { slot, auto: false, aimX: ax, aimY: ay };
  b.aimX = ax;
  b.aimY = ay;
  b.hasAim = true;
}
