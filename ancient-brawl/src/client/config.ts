// Constantes de presentación (no afectan la simulación).

/** Píxeles por tile en el mundo dibujado (la cámara aplica zoom encima). */
export const TILE = 64;

/** Tiles mínimos visibles en el lado más corto de la pantalla. */
export const MIN_VISIBLE_TILES = 17;

export const TEAM_COLORS = [0x3d8bff, 0xff4b4b] as const;
export const TEAM_NAMES = ['Azul', 'Rojo'] as const;
export const SELF_COLOR = 0x5ee35e;

export const UI_FONT = '"Trebuchet MS", "Segoe UI", Verdana, Arial, sans-serif';

/** Densidad de píxeles usada para el canvas (limitada por rendimiento). */
export const DPR = Math.min(window.devicePixelRatio || 1, 2);

export function hex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}

/** Mezcla dos colores (t=0 => a, t=1 => b). */
export function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export function lighten(c: number, t: number): number {
  return mixColor(c, 0xffffff, t);
}

export function darken(c: number, t: number): number {
  return mixColor(c, 0x000000, t);
}
