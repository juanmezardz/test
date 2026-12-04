// Esquema de DATOS de héroes y habilidades. El archivo src/data/heroes.ts
// debe cumplir estos tipos. Todo es "data-driven": agregar un héroe nuevo es
// agregar una entrada con estas formas; sólo si necesita una mecánica que no
// existe hay que agregar un nuevo `kind` en src/sim/abilities/.
//
// Unidades: distancias en tiles, tiempos en segundos, velocidades en tiles/s,
// ángulos en grados, porcentajes como fracción (0.3 = 30 %).

export type Slot = 'basic' | 'super' | 'gadget';

// ---------------------------------------------------------------------------
// Efectos que una habilidad aplica a quien golpea (o al lanzador).
// ---------------------------------------------------------------------------
export type EffectDef =
  /** Ralentiza: amount = fracción de velocidad perdida (0.3 = -30 %). */
  | { type: 'slow'; amount: number; duration: number }
  /** Aturde: no se mueve, no ataca y cancela canalizaciones. */
  | { type: 'stun'; duration: number }
  /** Enraíza: no se mueve pero puede atacar. */
  | { type: 'root'; duration: number }
  /** Empuja lejos del origen del golpe. */
  | { type: 'knockback'; distance: number; speed?: number }
  /** Jala hacia el lanzador (gancho). */
  | { type: 'pull'; speed: number }
  /** Daño por segundo durante `duration`. */
  | { type: 'dot'; dps: number; duration: number }
  /** No recibe daño ni efectos. */
  | { type: 'invulnerable'; duration: number }
  /** Inmune a control (slow, stun, root, knockback, pull). Sí recibe daño. */
  | { type: 'immune'; duration: number }
  /** Velocidad de movimiento extra: amount = fracción (0.2 = +20 %). */
  | { type: 'haste'; amount: number; duration: number };

export type EffectType = EffectDef['type'];

/** Pistas para la IA de bots sobre cuándo vale la pena usar la habilidad. */
export interface AbilityAiHints {
  /** Mínimo de enemigos que debería alcanzar (por defecto 1). */
  minTargets?: number;
  /** Úsala sólo si el objetivo tiene menos de esta fracción de vida. */
  targetHpBelow?: number;
  /** No la uses si hay un enemigo más cerca que esto (ej. Sniper apuntando). */
  unsafeIfEnemyCloserThan?: number;
  /** Distancia preferida al objetivo para lanzarla (por defecto el rango). */
  preferredRange?: number;
  /** Úsala para escapar cuando el bot huye (ej. Fissure). */
  defensive?: boolean;
}

interface AbilityCommon {
  name: string;
  description?: string;
  /** Alcance máximo en tiles (recorrido del proyectil, largo del cono, distancia de lanzamiento...). */
  range: number;
  /** Daño a cada enemigo alcanzado. */
  damage?: number;
  /** Efectos aplicados a cada enemigo alcanzado. */
  effects?: EffectDef[];
  /** Efectos aplicados al lanzador al usarla (ej. invulnerable, inmune). */
  selfEffects?: EffectDef[];
  /** Destruye paredes destructibles que toca. Por defecto: true en súpers. */
  breaksWalls?: boolean;
  /** Si no hay objetivo válido no se lanza (y no se gasta). */
  requiresTarget?: boolean;
  /** Color principal del efecto visual. */
  color: number;
  /** Estilo visual opcional que interpreta el renderer. */
  fx?: string;
  ai?: AbilityAiHints;
}

/** Proyectil (con `pierce` = proyectil que atraviesa; con `homing` = teledirigido). */
export interface ProjectileAbility extends AbilityCommon {
  kind: 'projectile';
  speed: number;
  radius: number;
  pierce?: boolean;
  /** Varios proyectiles en abanico. */
  count?: number;
  spreadDeg?: number;
  /** Velocidad de giro en grados/s hacia el objetivo fijado. */
  homingTurnDeg?: number;
}

/** Gancho: proyectil que jala al primer enemigo hacia el lanzador. */
export interface HookAbility extends AbilityCommon {
  kind: 'hook';
  speed: number;
  radius: number;
  pullSpeed: number;
}

/** Golpe instantáneo en cono frente al lanzador. */
export interface ConeAbility extends AbilityCommon {
  kind: 'cone';
  angleDeg: number;
}

/**
 * Área circular. `delay` = tiempo hasta explotar (área con delay). Con
 * `duration` > 0 se vuelve una zona persistente que hace daño por tick.
 */
export interface AreaAbility extends AbilityCommon {
  kind: 'area';
  radius: number;
  delay: number;
  /** target: en el punto apuntado; self: centrada en el lanzador; front: a `range` tiles al frente. */
  placement: 'target' | 'self' | 'front';
  duration?: number;
  tickInterval?: number;
  tickDamage?: number;
  /** Daño extra por cada enemigo adicional dentro (Echo Slam). */
  bonusDamagePerTarget?: number;
}

/** Aura pegada al lanzador que daña por tick durante `duration`. */
export interface AuraAbility extends AbilityCommon {
  kind: 'aura';
  radius: number;
  duration: number;
  tickInterval: number;
  tickDamage: number;
  /** Daño por segundo que se hace a sí mismo (Rot). */
  selfDamagePerSecond?: number;
}

/**
 * Dash/salto. Sin `chain`: salta al punto apuntado y golpea al aterrizar.
 * Con `chain`: salta entre enemigos cercanos golpeando varias veces (Omnislash).
 */
export interface DashAbility extends AbilityCommon {
  kind: 'dash';
  speed?: number;
  landRadius?: number;
  chain?: { hits: number; interval: number; bounceRadius: number };
}

/**
 * Canalización: el lanzador queda quieto `duration` s (un stun la cancela).
 * Puede lanzar sub-habilidades periódicas en puntos aleatorios (`onTick`) y/o
 * una al terminar (`onComplete`), opcionalmente contra un objetivo fijado.
 */
export interface ChannelAbility extends AbilityCommon {
  kind: 'channel';
  duration: number;
  canMove?: boolean;
  radius?: number;
  minRadius?: number;
  interval?: number;
  onTick?: AbilityDef;
  onComplete?: AbilityDef;
  lockTarget?: boolean;
}

/** Rayo instantáneo (con `delay` opcional). `nearest` apunta solo al enemigo más cercano. */
export interface BeamAbility extends AbilityCommon {
  kind: 'beam';
  delay: number;
  width: number;
  targeting: 'line' | 'nearest';
  pierce?: boolean;
}

/** Pared temporal en línea que bloquea movimiento y proyectiles de todos. */
export interface WallAbility extends AbilityCommon {
  kind: 'wall';
  length: number;
  thickness: number;
  duration: number;
  /** Distancia desde el lanzador a la que empieza la pared. */
  offset?: number;
}

export type AbilityDef =
  | ProjectileAbility
  | HookAbility
  | ConeAbility
  | AreaAbility
  | AuraAbility
  | DashAbility
  | ChannelAbility
  | BeamAbility
  | WallAbility;

export type AbilityKind = AbilityDef['kind'];

/** Ataque básico: además tiene un tiempo mínimo entre disparos. */
export type BasicDef = AbilityDef & { cooldown: number };
/** Gadget: habilidad activa con enfriamiento. */
export type GadgetDef = AbilityDef & { cooldown: number };

// ---------------------------------------------------------------------------
// Pasivas
// ---------------------------------------------------------------------------
interface PassiveCommon {
  name: string;
  description: string;
}

export type PassiveDef =
  /** +vida máxima por eliminación (Flesh Heap). */
  | (PassiveCommon & { type: 'killMaxHp'; amount: number })
  /** Aliados cercanos (incluido él) recargan munición más rápido (Arcane Aura). */
  | (PassiveCommon & { type: 'reloadAura'; radius: number; multiplier: number })
  /** Cada N-ésimo básico agrega daño y efectos (Headshot). */
  | (PassiveCommon & { type: 'everyNthBasic'; n: number; bonusDamage?: number; effects: EffectDef[] })
  /** Probabilidad de crítico en ciertos slots. */
  | (PassiveCommon & { type: 'crit'; chance: number; multiplier: number; slots: Slot[] })
  /** Cada habilidad usada da cargas de velocidad (Fiery Soul). */
  | (PassiveCommon & {
      type: 'castStacks';
      maxStacks: number;
      duration: number;
      moveSpeedPerStack: number;
      attackSpeedPerStack: number;
      slots: Slot[];
    })
  /** Cada habilidad genera una onda alrededor (Aftershock). */
  | (PassiveCommon & {
      type: 'castShockwave';
      radius: number;
      damage: number;
      effects: EffectDef[];
      cooldown: number;
      slots: Slot[];
    })
  | (PassiveCommon & { type: 'none' });

/** Perfil de comportamiento de la IA para un héroe. */
export interface HeroAiProfile {
  /** Distancia a la que le gusta pelear. */
  idealRange: number;
  /** Fracción de vida bajo la que se retira. */
  retreatHp: number;
  /** 0..1: qué tan agresivo es persiguiendo. */
  aggression: number;
}

export interface HeroDef {
  id: string;
  name: string;
  /** Letra que se dibuja en el círculo. */
  initial: string;
  role: string;
  description: string;
  /** Color del cuerpo. */
  color: number;
  hp: number;
  /** Velocidad en tiles por segundo. */
  speed: number;
  radius?: number;
  /** Segundos para recargar UNA munición. */
  reload: number;
  maxAmmo?: number;
  /** Daño con el básico necesario para llenar el súper. */
  superChargeDamage: number;
  basic: BasicDef;
  super: AbilityDef;
  gadget: GadgetDef;
  passive: PassiveDef;
  ai: HeroAiProfile;
  /** No aparece en la selección (muñeco de prueba). */
  hidden?: boolean;
}
