// Reglas del modo de juego: 'training' (práctica con muñecos, sin reglas de
// victoria) y 'gemGrab' (Atrapagemas, ver ./gemGrab.ts).

import { MATCH_DURATION } from '../constants';
import type { PlayerInput } from '../input';
import { emptyInput } from '../input';
import type { HeroState, ModeKind, ModeState, World } from '../types';
import { dropGems, FIRST_GEM_AT, updateGemGrab } from './gemGrab';

export function createModeState(kind: ModeKind): ModeState {
  return {
    kind,
    duration: kind === 'training' ? 0 : MATCH_DURATION,
    timeLeft: kind === 'training' ? 0 : MATCH_DURATION,
    nextGemAt: FIRST_GEM_AT,
    gemsSpawned: 0,
    teamGems: [0, 0],
    countdownTeam: -1,
    countdownEndsAt: 0,
    winner: null,
    ended: false,
    endedAt: 0,
  };
}

export function updateMode(world: World): void {
  if (world.mode.kind === 'gemGrab') updateGemGrab(world);
}

export function onHeroDeath(world: World, hero: HeroState): void {
  if (world.mode.kind === 'gemGrab') dropGems(world, hero);
}

/** Entrada de los muñecos de práctica: algunos caminan de lado a lado. */
export function dummyInput(world: World, h: HeroState): PlayerInput {
  const input = emptyInput();
  if (!h.patrol) return input;
  const target = h.spawnX + 3 * Math.sign(Math.sin(world.time * 0.55 + h.id));
  const dx = target - h.x;
  input.moveX = Math.abs(dx) > 0.1 ? Math.sign(dx) : 0;
  return input;
}
