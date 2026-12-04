// Generador pseudoaleatorio determinista (mulberry32). La simulación NUNCA usa
// Math.random: así, con la misma semilla y las mismas entradas, una partida se
// reproduce igual (clave para un futuro servidor autoritativo o replays).

export interface RngState {
  seed: number;
}

export function createRng(seed: number): RngState {
  return { seed: seed >>> 0 };
}

/** Número en [0, 1). */
export function rand(r: RngState): number {
  r.seed = (r.seed + 0x6d2b79f5) >>> 0;
  let t = r.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(r: RngState, min: number, max: number): number {
  return min + (max - min) * rand(r);
}

export function randInt(r: RngState, min: number, maxInclusive: number): number {
  return min + Math.floor(rand(r) * (maxInclusive - min + 1));
}

export function chance(r: RngState, p: number): boolean {
  return rand(r) < p;
}

/** Aproximación de una normal estándar (suma de uniformes). */
export function randNormal(r: RngState): number {
  return (rand(r) + rand(r) + rand(r) + rand(r) - 2) * 1.732;
}

export function pick<T>(r: RngState, arr: readonly T[]): T {
  return arr[Math.floor(rand(r) * arr.length)];
}

export function shuffle<T>(r: RngState, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(r) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}
