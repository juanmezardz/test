// Movimiento de círculos contra el mapa de tiles y las paredes temporales.

import { blocksMove, tileAt } from './grid';
import { Tile } from './types';
import { closestPointOnSegment } from './math';
import type { World } from './types';

interface Circle {
  x: number;
  y: number;
  radius: number;
}

/**
 * Empuja el círculo fuera de los tiles sólidos y paredes temporales que
 * solapa. Devuelve true si hubo contacto.
 */
export function resolveCollisions(world: World, c: Circle, ignoreWater = false): boolean {
  let touched = false;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    const r = c.radius;
    const minTx = Math.floor(c.x - r);
    const maxTx = Math.floor(c.x + r);
    const minTy = Math.floor(c.y - r);
    const maxTy = Math.floor(c.y + r);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const tile = tileAt(world.map, tx, ty);
        if (!blocksMove(tile) || (ignoreWater && tile === Tile.Water)) continue;
        // Punto más cercano del rectángulo del tile al centro del círculo.
        const cx = Math.max(tx, Math.min(c.x, tx + 1));
        const cy = Math.max(ty, Math.min(c.y, ty + 1));
        const dx = c.x - cx;
        const dy = c.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          const push = r - d;
          c.x += (dx / d) * push;
          c.y += (dy / d) * push;
        } else {
          // El centro quedó dentro del tile: sal por el lado más cercano.
          const left = c.x - tx;
          const right = tx + 1 - c.x;
          const top = c.y - ty;
          const bottom = ty + 1 - c.y;
          const m = Math.min(left, right, top, bottom);
          if (m === left) c.x = tx - r;
          else if (m === right) c.x = tx + 1 + r;
          else if (m === top) c.y = ty - r;
          else c.y = ty + 1 + r;
        }
        moved = true;
      }
    }
    for (const w of world.walls) {
      if (w.dead) continue;
      const p = closestPointOnSegment(c.x, c.y, w.ax, w.ay, w.bx, w.by);
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const minD = r + w.halfWidth;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      let nx: number;
      let ny: number;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nx = dx / d;
        ny = dy / d;
      } else {
        // Justo sobre la línea: empuja perpendicular.
        const sx = w.bx - w.ax;
        const sy = w.by - w.ay;
        const sl = Math.sqrt(sx * sx + sy * sy) || 1;
        nx = -sy / sl;
        ny = sx / sl;
      }
      c.x = p.x + nx * minD;
      c.y = p.y + ny * minD;
      moved = true;
    }
    if (!moved) break;
    touched = true;
  }
  // Nunca fuera del mapa.
  c.x = Math.max(c.radius, Math.min(world.map.width - c.radius, c.x));
  c.y = Math.max(c.radius, Math.min(world.map.height - c.radius, c.y));
  return touched;
}

/**
 * Mueve un círculo (dx, dy) con sub-pasos para no atravesar paredes.
 * Devuelve la distancia efectivamente recorrida.
 */
export function moveCircle(world: World, c: Circle, dx: number, dy: number, ignoreWater = false): number {
  const total = Math.sqrt(dx * dx + dy * dy);
  if (total < 1e-9) return 0;
  const startX = c.x;
  const startY = c.y;
  const steps = Math.max(1, Math.ceil(total / (c.radius * 0.5)));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    c.x += sx;
    c.y += sy;
    resolveCollisions(world, c, ignoreWater);
  }
  const mx = c.x - startX;
  const my = c.y - startY;
  return Math.sqrt(mx * mx + my * my);
}

/** ¿Cabe un círculo de radio r en (x, y) sin tocar nada sólido? */
export function isFreeSpot(world: World, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > world.map.width - r || y > world.map.height - r) return false;
  const minTx = Math.floor(x - r);
  const maxTx = Math.floor(x + r);
  const minTy = Math.floor(y - r);
  const maxTy = Math.floor(y + r);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!blocksMove(tileAt(world.map, tx, ty))) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      const ddx = x - cx;
      const ddy = y - cy;
      if (ddx * ddx + ddy * ddy < r * r) return false;
    }
  }
  for (const w of world.walls) {
    if (w.dead) continue;
    const p = closestPointOnSegment(x, y, w.ax, w.ay, w.bx, w.by);
    const ddx = x - p.x;
    const ddy = y - p.y;
    const minD = r + w.halfWidth;
    if (ddx * ddx + ddy * ddy < minD * minD) return false;
  }
  return true;
}

/** Busca el lugar libre más cercano a (x, y) en espiral (para salir del agua, etc.). */
export function findFreeSpotNear(world: World, x: number, y: number, r: number): { x: number; y: number } {
  if (isFreeSpot(world, x, y, r)) return { x, y };
  for (let ring = 1; ring <= 24; ring++) {
    const d = ring * 0.25;
    const steps = 8 + ring * 2;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      if (isFreeSpot(world, px, py, r)) return { x: px, y: py };
    }
  }
  return { x, y };
}
