// Estado de la SIMULACIÓN. Son objetos planos (sin métodos ni referencias a
// Phaser) para que en el futuro un servidor autoritativo pueda correr la misma
// simulación y enviar snapshots a los clientes.

import type {
  AbilityKind,
  ChannelAbility,
  DashAbility,
  EffectDef,
  Slot,
} from './defs';
import type { RngState } from './rng';
import type { Vec2 } from './math';

export type TeamId = 0 | 1;
/** 0 = azul (equipo del jugador, abajo). 1 = rojo (arriba). */
export const TEAM_BLUE: TeamId = 0;
export const TEAM_RED: TeamId = 1;

export const Tile = {
  Floor: 0,
  Wall: 1,
  Box: 2,
  Bush: 3,
  Water: 4,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

export interface MapState {
  name: string;
  width: number;
  height: number;
  tiles: Uint8Array;
  spawns: [Vec2[], Vec2[]];
  gemMine: Vec2;
  dummySpots: Vec2[];
  /** Se incrementa cada vez que cambia un tile (para redibujar). */
  version: number;
}

export type StatusType =
  | 'slow'
  | 'stun'
  | 'root'
  | 'dot'
  | 'invulnerable'
  | 'immune'
  | 'haste'
  | 'attackSpeed';

export interface StatusEffect {
  type: StatusType;
  until: number;
  amount: number;
  sourceId: number;
  /** Para DoT: próximo tick. */
  nextTick: number;
  /** Para efectos acumulables (Fiery Soul). */
  stacks: number;
  /** Identidad para refrescar en vez de duplicar ('' = independiente). */
  key: string;
}

/** Movimiento forzado (empuje, jalón de gancho, salto). */
export interface ForcedMove {
  kind: 'knockback' | 'pull' | 'leap';
  dirX: number;
  dirY: number;
  speed: number;
  /** Distancia restante (knockback / leap). */
  remaining: number;
  /** Para pull: id de la entidad hacia la que se jala. */
  towardId: number;
  /** Límite de seguridad. */
  until: number;
  /** Para leap: habilidad que se resuelve al aterrizar. */
  leap: DashAbility | null;
  slot: Slot;
}

export interface ChannelState {
  slot: Slot;
  def: ChannelAbility;
  startedAt: number;
  endsAt: number;
  nextTickAt: number;
  targetId: number;
  dirX: number;
  dirY: number;
}

/** Secuencia de golpes encadenados (Omnislash). */
export interface ChainState {
  def: DashAbility;
  slot: Slot;
  hitsLeft: number;
  nextHitAt: number;
  lastTargetId: number;
  /** Primer objetivo elegido al lanzar (-1 = elegir al azar). */
  nextTargetId: number;
}

export interface HeroState {
  id: number;
  team: TeamId;
  defId: string;
  name: string;
  isBot: boolean;
  isDummy: boolean;
  /** Muñeco que camina de lado a lado (modo práctica). */
  patrol: boolean;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /** Velocidad real del último tick (tiles/s). La IA la usa para predecir. */
  vx: number;
  vy: number;
  /** Ángulo hacia donde mira (radianes). */
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  bonusMaxHp: number;
  ammo: number;
  maxAmmo: number;
  /** Segundos hasta poder volver a usar el básico. */
  attackLock: number;
  /** 0..1 */
  superCharge: number;
  /** Segundos restantes de enfriamiento del gadget. */
  gadgetCd: number;
  alive: boolean;
  respawnAt: number;
  /** Último momento en que atacó o recibió daño (para la regeneración). */
  lastCombatAt: number;
  nextRegenAt: number;
  /** Visible aunque esté en un arbusto hasta este momento. */
  revealedUntil: number;
  inBush: boolean;
  /** ¿Lo ve el equipo 0 / el equipo 1? */
  visibleTo: [boolean, boolean];
  /** Gemas que lleva encima ahora. */
  gems: number;
  /** Gemas recogidas en toda la partida (estadística). */
  gemsPicked: number;
  kills: number;
  deaths: number;
  damageDealt: number;
  basicCount: number;
  passiveReadyAt: number;
  statuses: StatusEffect[];
  forced: ForcedMove | null;
  channel: ChannelState | null;
  chain: ChainState | null;
  spawnX: number;
  spawnY: number;
  spawnProtectedUntil: number;
}

export interface ProjectileState {
  id: number;
  ownerId: number;
  team: TeamId;
  slot: Slot;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  dirX: number;
  dirY: number;
  speed: number;
  radius: number;
  maxDist: number;
  traveled: number;
  pierce: boolean;
  hitIds: number[];
  damage: number;
  effects: EffectDef[];
  breaksWalls: boolean;
  homingTargetId: number;
  /** rad/s */
  turnRate: number;
  hook: boolean;
  pullSpeed: number;
  returning: boolean;
  color: number;
  fx: string;
  /** Marcado por una pasiva (ej. Headshot) para dibujarlo distinto. */
  empowered: boolean;
  dead: boolean;
}

export interface ZoneState {
  id: number;
  ownerId: number;
  team: TeamId;
  slot: Slot;
  x: number;
  y: number;
  radius: number;
  /** Si != -1, la zona sigue a esta entidad (aura). */
  attachId: number;
  createdAt: number;
  triggerAt: number;
  triggered: boolean;
  endsAt: number;
  tickInterval: number;
  nextTickAt: number;
  damage: number;
  tickDamage: number;
  effects: EffectDef[];
  bonusDamagePerTarget: number;
  selfDps: number;
  breaksWalls: boolean;
  color: number;
  fx: string;
  dead: boolean;
}

export interface BeamState {
  id: number;
  ownerId: number;
  team: TeamId;
  slot: Slot;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  createdAt: number;
  fireAt: number;
  fired: boolean;
  fadeAt: number;
  damage: number;
  effects: EffectDef[];
  pierce: boolean;
  /** Objetivo fijado (targeting 'nearest'), -1 si es en línea. */
  targetId: number;
  breaksWalls: boolean;
  color: number;
  fx: string;
  dead: boolean;
}

export interface WallState {
  id: number;
  ownerId: number;
  team: TeamId;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfWidth: number;
  createdAt: number;
  endsAt: number;
  color: number;
  dead: boolean;
}

export interface GemState {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  pickableAt: number;
  dead: boolean;
}

export type ModeKind = 'gemGrab' | 'training';

export interface ModeState {
  kind: ModeKind;
  duration: number;
  timeLeft: number;
  nextGemAt: number;
  gemsSpawned: number;
  teamGems: [number, number];
  /** Equipo con cuenta regresiva activa (-1 = ninguno). */
  countdownTeam: TeamId | -1;
  countdownEndsAt: number;
  /** null = en curso, -1 = empate. */
  winner: TeamId | -1 | null;
  ended: boolean;
  endedAt: number;
}

export interface PlayerSlotConfig {
  team: TeamId;
  heroId: string;
  isBot: boolean;
  isDummy?: boolean;
  patrol?: boolean;
  name?: string;
  /** Posición inicial explícita (si no, se usa el spawn del equipo). */
  spawn?: Vec2;
}

export interface MatchConfig {
  mode: ModeKind;
  seed: number;
  players: PlayerSlotConfig[];
}

export type SimEvent =
  | {
      t: 'cast';
      id: number;
      slot: Slot;
      kind: AbilityKind;
      x: number;
      y: number;
      angle: number;
      range: number;
      /** Semiángulo del cono en radianes (sólo conos). */
      halfAngle: number;
      color: number;
      fx: string;
      name: string;
    }
  | { t: 'damage'; id: number; src: number; amount: number; crit: boolean; x: number; y: number; dot: boolean }
  | { t: 'heal'; id: number; amount: number; x: number; y: number }
  | { t: 'death'; id: number; killer: number; x: number; y: number }
  | { t: 'respawn'; id: number; x: number; y: number }
  | { t: 'projEnd'; x: number; y: number; color: number; fx: string; reason: 'wall' | 'range' | 'hit' }
  | { t: 'zone'; x: number; y: number; radius: number; color: number; fx: string; slot: Slot }
  | { t: 'beam'; x1: number; y1: number; x2: number; y2: number; color: number; width: number; fx: string }
  | { t: 'tile'; tx: number; ty: number }
  | { t: 'status'; id: number; status: StatusType | 'knockback' | 'pull' }
  | { t: 'blink'; id: number; x1: number; y1: number; x2: number; y2: number }
  | { t: 'text'; id: number; text: string; color: number }
  | { t: 'castFail'; id: number; slot: Slot; reason: string }
  /** id = gema (spawn) o héroe que la recogió/soltó (pickup/drop). */
  | { t: 'gem'; kind: 'spawn' | 'pickup' | 'drop'; x: number; y: number; id: number }
  | { t: 'wallUp'; ax: number; ay: number; bx: number; by: number; color: number }
  | { t: 'channel'; id: number; state: 'start' | 'end' | 'cancel' }
  | { t: 'countdown'; team: TeamId | -1 }
  | { t: 'end'; winner: TeamId | -1 };

export interface World {
  tick: number;
  time: number;
  dt: number;
  rng: RngState;
  nextId: number;
  config: MatchConfig;
  map: MapState;
  heroes: HeroState[];
  projectiles: ProjectileState[];
  zones: ZoneState[];
  beams: BeamState[];
  walls: WallState[];
  gems: GemState[];
  mode: ModeState;
  /** Eventos generados en el último paso (los consume el cliente). */
  events: SimEvent[];
}
