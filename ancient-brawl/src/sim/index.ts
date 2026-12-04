// API pública de la simulación (lo que usa el cliente o un servidor).
export * from './types';
export * from './input';
export * from './constants';
export type * from './defs';
export { createWorld, stepWorld } from './world';
export { getHeroDef, playableHeroes } from './heroDefs';
export { findHero } from './entities';
export { tileAt } from './grid';
export { effectiveReach, isSelfCast, needsTarget } from './abilities/common';
