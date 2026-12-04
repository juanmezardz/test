// Constantes globales de reglas. Los números de cada héroe viven en
// src/data/heroes.ts; aquí sólo hay reglas comunes del juego.

/** Frecuencia fija de la simulación. */
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;

/** Radio por defecto de un héroe (tiles). */
export const HERO_RADIUS = 0.45;
export const DEFAULT_MAX_AMMO = 3;

/** Regeneración: tras REGEN_DELAY s sin atacar ni recibir daño, cura un % por pulso. */
export const REGEN_DELAY = 3;
export const REGEN_INTERVAL = 1;
export const REGEN_FRACTION = 0.13;

export const RESPAWN_TIME = 3;
export const SPAWN_PROTECTION = 1.5;

/** Arbustos: a esta distancia un enemigo te ve aunque estés escondido. */
export const BUSH_REVEAL_DIST = 2.2;
/** Al atacar desde un arbusto quedas visible este tiempo. */
export const ATTACK_REVEAL_TIME = 1.0;
/** Al recibir daño en un arbusto quedas visible este tiempo. */
export const HIT_REVEAL_TIME = 0.6;

/** Muñeco de práctica: se cura por completo tras este tiempo sin recibir daño. */
export const DUMMY_RESET_TIME = 2.5;

// Atrapagemas
export const MATCH_DURATION = 150;
export const GEM_SPAWN_INTERVAL = 7;
export const GEMS_TO_WIN = 10;
export const GEM_COUNTDOWN = 15;
export const GEM_PICKUP_RADIUS = 0.35;
export const MAX_GEMS_ON_FLOOR = 20;
