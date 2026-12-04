// Utilidades matemáticas puras (sin dependencias). Todas las distancias de la
// simulación están en "tiles" (1 = un casillero del mapa).

export interface Vec2 {
  x: number;
  y: number;
}

export const TAU = Math.PI * 2;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function len(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Normaliza (x,y). Si el vector es casi nulo devuelve el fallback. */
export function normalize(x: number, y: number, fallback: Vec2 = { x: 1, y: 0 }): Vec2 {
  const l = Math.sqrt(x * x + y * y);
  if (l < 1e-6) return { x: fallback.x, y: fallback.y };
  return { x: x / l, y: y / l };
}

export function angleOf(x: number, y: number): number {
  return Math.atan2(y, x);
}

export function fromAngle(a: number, length = 1): Vec2 {
  return { x: Math.cos(a) * length, y: Math.sin(a) * length };
}

/** Diferencia angular con signo en (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

/** Rota el ángulo `from` hacia `to` como máximo `maxStep` radianes. */
export function rotateTowards(from: number, to: number, maxStep: number): number {
  const d = angleDiff(from, to);
  if (Math.abs(d) <= maxStep) return to;
  return from + Math.sign(d) * maxStep;
}

/** Punto más cercano del segmento AB al punto P. Devuelve también t en [0,1]. */
export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const l2 = abx * abx + aby * aby;
  let t = l2 > 1e-9 ? ((px - ax) * abx + (py - ay) * aby) / l2 : 0;
  t = clamp(t, 0, 1);
  return { x: ax + abx * t, y: ay + aby * t, t };
}

/** Distancia de P al segmento AB. */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const c = closestPointOnSegment(px, py, ax, ay, bx, by);
  return dist(px, py, c.x, c.y);
}

/** Intersección de dos segmentos (p1-p2 y p3-p4). Devuelve t sobre el primero o -1. */
export function segmentIntersect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): number {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return -1;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return -1;
  return t;
}
