import type Phaser from 'phaser';
import type { AbilityDef } from '../../sim/defs';
import { TILE } from '../config';

function dashedCircle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number, alpha: number): void {
  const segs = Math.max(16, Math.round(r / 9));
  g.lineStyle(3, color, alpha);
  for (let i = 0; i < segs; i += 2) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    g.beginPath();
    g.arc(x, y, r, a0, a1, false);
    g.strokePath();
  }
}

/** Rectángulo orientado desde (x,y) en dirección (dx,dy). */
function beam(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  dx: number,
  dy: number,
  start: number,
  length: number,
  width: number,
  color: number,
  alpha: number,
): void {
  const px = -dy * (width / 2);
  const py = dx * (width / 2);
  const sx = x + dx * start;
  const sy = y + dy * start;
  const ex = x + dx * (start + length);
  const ey = y + dy * (start + length);
  const pts = [
    { x: sx + px, y: sy + py },
    { x: ex + px, y: ey + py },
    { x: ex - px, y: ey - py },
    { x: sx - px, y: sy - py },
  ];
  g.fillStyle(color, alpha * 0.28);
  g.fillPoints(pts, true);
  g.lineStyle(3, color, alpha);
  g.strokePoints(pts, true, true);
}

/**
 * Dibuja el indicador de rango/área de una habilidad, tal como el jugador la
 * está apuntando. Funciona con cualquier tipo de habilidad (data-driven).
 *
 * @param hx,hy  posición del héroe (tiles)
 * @param aimX,aimY vector de apuntado (tiles, relativo)
 * @param facing ángulo de respaldo si no hay vector
 */
export function drawAbilityIndicator(
  g: Phaser.GameObjects.Graphics,
  def: AbilityDef,
  hx: number,
  hy: number,
  aimX: number,
  aimY: number,
  facing: number,
  color: number,
  alpha: number,
): void {
  const l = Math.sqrt(aimX * aimX + aimY * aimY);
  const dx = l > 1e-4 ? aimX / l : Math.cos(facing);
  const dy = l > 1e-4 ? aimY / l : Math.sin(facing);
  const x = hx * TILE;
  const y = hy * TILE;
  const ang = Math.atan2(dy, dx);
  const range = def.range * TILE;

  switch (def.kind) {
    case 'projectile':
    case 'hook': {
      const w = Math.max(0.28, def.radius * 2) * TILE;
      const count = def.kind === 'projectile' ? Math.max(1, def.count ?? 1) : 1;
      const spread = def.kind === 'projectile' ? ((def.spreadDeg ?? 0) * Math.PI) / 180 : 0;
      for (let i = 0; i < count; i++) {
        const a = count > 1 ? ang + (i / (count - 1) - 0.5) * spread : ang;
        beam(g, x, y, Math.cos(a), Math.sin(a), 18, range - 18, w, color, alpha);
      }
      break;
    }
    case 'cone': {
      const half = ((def.angleDeg / 2) * Math.PI) / 180;
      g.fillStyle(color, alpha * 0.28);
      g.slice(x, y, range, ang - half, ang + half, false);
      g.fillPath();
      g.lineStyle(3, color, alpha);
      g.slice(x, y, range, ang - half, ang + half, false);
      g.strokePath();
      break;
    }
    case 'area': {
      const r = def.radius * TILE;
      let cx = x;
      let cy = y;
      if (def.placement === 'front') {
        cx = x + dx * range;
        cy = y + dy * range;
      } else if (def.placement === 'target') {
        const d = Math.min(l, def.range) * TILE;
        cx = x + dx * d;
        cy = y + dy * d;
        dashedCircle(g, x, y, range, color, alpha * 0.55);
      }
      g.fillStyle(color, alpha * 0.28);
      g.fillCircle(cx, cy, r);
      g.lineStyle(3, color, alpha);
      g.strokeCircle(cx, cy, r);
      break;
    }
    case 'aura': {
      g.fillStyle(color, alpha * 0.22);
      g.fillCircle(x, y, def.radius * TILE);
      g.lineStyle(3, color, alpha);
      g.strokeCircle(x, y, def.radius * TILE);
      break;
    }
    case 'beam': {
      if (def.targeting === 'nearest') {
        dashedCircle(g, x, y, range, color, alpha);
        g.fillStyle(color, alpha * 0.12);
        g.fillCircle(x, y, range);
      } else {
        beam(g, x, y, dx, dy, 18, range - 18, def.width * TILE, color, alpha);
      }
      break;
    }
    case 'dash': {
      dashedCircle(g, x, y, range, color, alpha);
      g.fillStyle(color, alpha * 0.1);
      g.fillCircle(x, y, range);
      const d = Math.min(l, def.range) * TILE;
      g.lineStyle(3, color, alpha);
      g.lineBetween(x, y, x + dx * d, y + dy * d);
      g.strokeCircle(x + dx * d, y + dy * d, 0.5 * TILE);
      break;
    }
    case 'channel': {
      if (def.lockTarget) {
        beam(g, x, y, dx, dy, 18, range - 18, 0.3 * TILE, color, alpha);
        dashedCircle(g, x, y, range, color, alpha * 0.45);
      } else {
        const r = (def.radius ?? def.range) * TILE;
        g.fillStyle(color, alpha * 0.22);
        g.fillCircle(x, y, r);
        g.lineStyle(3, color, alpha);
        g.strokeCircle(x, y, r);
      }
      break;
    }
    case 'wall': {
      const off = (def.offset ?? 0.8) * TILE;
      beam(g, x, y, dx, dy, off, def.length * TILE, def.thickness * TILE, color, alpha);
      break;
    }
  }
}
