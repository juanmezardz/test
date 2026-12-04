// Comandos de entrada que la simulación acepta por héroe y por tick. Tanto el
// jugador (teclado/mouse/táctil) como los bots producen este mismo formato, que
// es lo que viajaría por red hacia un servidor autoritativo.

import type { Slot } from './defs';

export interface CastCommand {
  slot: Slot;
  /** true = auto-aim al enemigo visible más cercano dentro del rango. */
  auto: boolean;
  /** Vector de apuntado relativo al héroe, en tiles (dirección + distancia). */
  aimX: number;
  aimY: number;
}

export interface PlayerInput {
  /** Dirección de movimiento (-1..1). Se normaliza si su largo supera 1. */
  moveX: number;
  moveY: number;
  /** Hacia dónde mira/apunta (relativo, tiles). hasAim=false => mira hacia donde camina. */
  aimX: number;
  aimY: number;
  hasAim: boolean;
  /** Habilidad a usar en este tick (como máximo una). */
  cast: CastCommand | null;
}

export function emptyInput(): PlayerInput {
  return { moveX: 0, moveY: 0, aimX: 0, aimY: 0, hasAim: false, cast: null };
}
