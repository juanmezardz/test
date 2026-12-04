// Navegación de los bots: A* sobre la grilla de tiles (8 direcciones, sin
// cortar esquinas). Las paredes temporales (Fissure) también bloquean.

import { blocksMove, tileAt } from '../grid';
import type { Vec2 } from '../math';
import { distToSegment } from '../math';
import { isFreeSpot } from '../physics';
import type { World } from '../types';

interface NavGrid {
  key: string;
  w: number;
  h: number;
  /** 1 = no se puede caminar. */
  blocked: Uint8Array;
}

// Caché por mundo: se recalcula sólo si cambia el mapa (cajas rotas) o las
// paredes temporales.
const cache = new WeakMap<World, NavGrid>();

function navGrid(world: World): NavGrid {
  let key = String(world.map.version);
  for (const wall of world.walls) if (!wall.dead) key += ',' + wall.id;
  const old = cache.get(world);
  if (old && old.key === key) return old;

  const { width: w, height: h } = world.map;
  const blocked = new Uint8Array(w * h);
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) if (blocksMove(tileAt(world.map, tx, ty))) blocked[ty * w + tx] = 1;
  }
  for (const wall of world.walls) {
    if (wall.dead) continue;
    const r = wall.halfWidth + 0.5;
    const minX = Math.max(0, Math.floor(Math.min(wall.ax, wall.bx) - r));
    const maxX = Math.min(w - 1, Math.floor(Math.max(wall.ax, wall.bx) + r));
    const minY = Math.max(0, Math.floor(Math.min(wall.ay, wall.by) - r));
    const maxY = Math.min(h - 1, Math.floor(Math.max(wall.ay, wall.by) + r));
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (distToSegment(tx + 0.5, ty + 0.5, wall.ax, wall.ay, wall.bx, wall.by) < r) blocked[ty * w + tx] = 1;
      }
    }
  }
  const grid = { key, w, h, blocked };
  cache.set(world, grid);
  return grid;
}

/** Tile libre más cercano (búsqueda en anillos). */
function nearestOpen(g: NavGrid, tx: number, ty: number): number {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < g.w && y < g.h;
  if (inside(tx, ty) && !g.blocked[ty * g.w + tx]) return ty * g.w + tx;
  for (let r = 1; r <= 6; r++) {
    let best = -1;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx;
        const y = ty + dy;
        if (!inside(x, y) || g.blocked[y * g.w + x]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = y * g.w + x;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

// Montículo binario mínimo de índices ordenados por f.
class MinHeap {
  private items: number[] = [];
  constructor(private f: Float32Array) {}
  get size(): number {
    return this.items.length;
  }
  push(i: number): void {
    const a = this.items;
    a.push(i);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.f[a[p]] <= this.f[a[k]]) break;
      [a[p], a[k]] = [a[k], a[p]];
      k = p;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < a.length && this.f[a[l]] < this.f[a[m]]) m = l;
        if (r < a.length && this.f[a[r]] < this.f[a[m]]) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k], a[m]];
        k = m;
      }
    }
    return top;
  }
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

/**
 * Camino de (sx,sy) a (gx,gy) como lista de puntos (centros de tile; el
 * último es el destino exacto si es alcanzable). null si no hay camino.
 */
export function findPath(world: World, sx: number, sy: number, gx: number, gy: number): Vec2[] | null {
  const g = navGrid(world);
  const start = nearestOpen(g, Math.floor(sx), Math.floor(sy));
  const goalTx = Math.floor(gx);
  const goalTy = Math.floor(gy);
  const goal = nearestOpen(g, goalTx, goalTy);
  if (start < 0 || goal < 0) return null;
  const exactGoal = goal === goalTy * g.w + goalTx;
  if (start === goal) return [exactGoal ? { x: gx, y: gy } : { x: (goal % g.w) + 0.5, y: Math.floor(goal / g.w) + 0.5 }];

  const n = g.w * g.h;
  const cost = new Float32Array(n).fill(Infinity);
  const f = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap(f);
  const gxT = goal % g.w;
  const gyT = Math.floor(goal / g.w);
  const heur = (i: number) => {
    const dx = Math.abs((i % g.w) - gxT);
    const dy = Math.abs(Math.floor(i / g.w) - gyT);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  cost[start] = 0;
  f[start] = heur(start);
  heap.push(start);

  while (heap.size > 0) {
    const cur = heap.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % g.w;
    const cy = Math.floor(cur / g.w);
    for (const [dx, dy, c] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const ni = ny * g.w + nx;
      if (g.blocked[ni] || closed[ni]) continue;
      // Diagonal sólo si ambos lados ortogonales están libres (no cortar esquinas).
      if (dx !== 0 && dy !== 0 && (g.blocked[cy * g.w + nx] || g.blocked[ny * g.w + cx])) continue;
      const nc = cost[cur] + c;
      if (nc >= cost[ni]) continue;
      cost[ni] = nc;
      from[ni] = cur;
      f[ni] = nc + heur(ni);
      heap.push(ni);
    }
  }
  if (from[goal] < 0) return null;

  const path: Vec2[] = [];
  for (let i = goal; i !== start; i = from[i]) path.push({ x: (i % g.w) + 0.5, y: Math.floor(i / g.w) + 0.5 });
  path.reverse();
  if (exactGoal) path[path.length - 1] = { x: gx, y: gy };
  return path;
}

/** ¿Puede un círculo de radio r caminar en línea recta de A a B? */
export function canWalk(world: World, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(1, Math.ceil(d / 0.3));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isFreeSpot(world, x0 + dx * t, y0 + dy * t, r)) return false;
  }
  return true;
}
