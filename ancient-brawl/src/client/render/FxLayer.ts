import Phaser from 'phaser';
import { hex, TILE, UI_FONT } from '../config';

/** Efecto visual transitorio dibujado con Graphics (coordenadas en px). */
interface Fx {
  kind: 'ring' | 'disc' | 'slash' | 'line' | 'puff';
  x: number;
  y: number;
  t0: number;
  dur: number;
  color: number;
  r0: number;
  r1: number;
  angle: number;
  half: number;
  x2: number;
  y2: number;
  width: number;
  ground: boolean;
}

interface Popup {
  text: Phaser.GameObjects.Text;
  t0: number;
  dur: number;
  x: number;
  y: number;
  rise: number;
}

/**
 * Capa de efectos transitorios (anillos de explosión, tajos, destellos) y
 * números flotantes de daño/curación.
 */
export class FxLayer {
  private groundGfx: Phaser.GameObjects.Graphics;
  private airGfx: Phaser.GameObjects.Graphics;
  private fx: Fx[] = [];
  private popups: Popup[] = [];
  private pool: Phaser.GameObjects.Text[] = [];

  constructor(private scene: Phaser.Scene) {
    this.groundGfx = scene.add.graphics().setDepth(4);
    this.airGfx = scene.add.graphics().setDepth(26);
  }

  private base(now: number, x: number, y: number, color: number, dur: number): Fx {
    return { kind: 'ring', x, y, t0: now, dur, color, r0: 0, r1: 0, angle: 0, half: 0, x2: 0, y2: 0, width: 4, ground: false };
  }

  /** Anillo que se expande (explosiones). Posición y radios en tiles. */
  ring(now: number, x: number, y: number, r0: number, r1: number, color: number, dur = 0.35, width = 6): void {
    const f = this.base(now, x * TILE, y * TILE, color, dur);
    f.kind = 'ring';
    f.r0 = r0 * TILE;
    f.r1 = r1 * TILE;
    f.width = width;
    f.ground = true;
    this.fx.push(f);
  }

  /** Disco relleno que se desvanece. */
  disc(now: number, x: number, y: number, r: number, color: number, dur = 0.3): void {
    const f = this.base(now, x * TILE, y * TILE, color, dur);
    f.kind = 'disc';
    f.r0 = r * TILE;
    f.r1 = r * TILE;
    f.ground = true;
    this.fx.push(f);
  }

  /** Tajo en cono (golpes cuerpo a cuerpo). */
  slash(now: number, x: number, y: number, angle: number, half: number, range: number, color: number, dur = 0.16): void {
    const f = this.base(now, x * TILE, y * TILE, color, dur);
    f.kind = 'slash';
    f.angle = angle;
    f.half = half;
    f.r1 = range * TILE;
    this.fx.push(f);
  }

  /** Línea que se desvanece (rayos, saltos). */
  line(now: number, x1: number, y1: number, x2: number, y2: number, color: number, width: number, dur = 0.25): void {
    const f = this.base(now, x1 * TILE, y1 * TILE, color, dur);
    f.kind = 'line';
    f.x2 = x2 * TILE;
    f.y2 = y2 * TILE;
    f.width = width;
    this.fx.push(f);
  }

  /** Pequeño estallido al impactar. */
  puff(now: number, x: number, y: number, color: number, size = 0.35): void {
    const f = this.base(now, x * TILE, y * TILE, color, 0.22);
    f.kind = 'puff';
    f.r0 = size * TILE * 0.3;
    f.r1 = size * TILE;
    this.fx.push(f);
  }

  /** Texto flotante (daño, curación, avisos). Posición en tiles. */
  popup(now: number, x: number, y: number, text: string, color: number, size = 22, dur = 0.8): void {
    let t = this.pool.pop();
    if (!t) {
      t = this.scene.add
        .text(0, 0, '', { fontFamily: UI_FONT, fontStyle: 'bold', color: '#ffffff', stroke: '#000000', strokeThickness: 5 })
        .setOrigin(0.5, 1)
        .setDepth(40)
        .setResolution(2);
    }
    t.setText(text);
    t.setFontSize(size);
    t.setColor(hex(color));
    t.setVisible(true);
    t.setAlpha(1);
    const jitter = ((this.popups.length * 37) % 11) - 5;
    this.popups.push({ text: t, t0: now, dur, x: x * TILE + jitter * 3, y: y * TILE - 46, rise: 46 });
  }

  update(now: number): void {
    const gg = this.groundGfx;
    const ag = this.airGfx;
    gg.clear();
    ag.clear();
    let w = 0;
    for (const f of this.fx) {
      const p = (now - f.t0) / f.dur;
      if (p >= 1) continue;
      this.fx[w++] = f;
      const g = f.ground ? gg : ag;
      const a = 1 - p;
      switch (f.kind) {
        case 'ring': {
          const r = f.r0 + (f.r1 - f.r0) * Math.sqrt(p);
          g.lineStyle(f.width * (1 - p * 0.6), f.color, a);
          g.strokeCircle(f.x, f.y, r);
          g.fillStyle(f.color, a * 0.18);
          g.fillCircle(f.x, f.y, r);
          break;
        }
        case 'disc':
          g.fillStyle(f.color, a * 0.45);
          g.fillCircle(f.x, f.y, f.r0);
          break;
        case 'slash': {
          const r = f.r1 * (0.75 + 0.25 * p);
          g.fillStyle(f.color, a * 0.45);
          g.slice(f.x, f.y, r, f.angle - f.half, f.angle + f.half, false);
          g.fillPath();
          g.lineStyle(5, 0xffffff, a * 0.9);
          g.beginPath();
          g.arc(f.x, f.y, r, f.angle - f.half, f.angle + f.half, false);
          g.strokePath();
          break;
        }
        case 'line':
          g.lineStyle(f.width * (1 - p * 0.5), f.color, a);
          g.lineBetween(f.x, f.y, f.x2, f.y2);
          g.lineStyle(f.width * 0.35, 0xffffff, a * 0.9);
          g.lineBetween(f.x, f.y, f.x2, f.y2);
          break;
        case 'puff': {
          const r = f.r0 + (f.r1 - f.r0) * p;
          g.fillStyle(f.color, a * 0.8);
          g.fillCircle(f.x, f.y, r);
          g.fillStyle(0xffffff, a * 0.6);
          g.fillCircle(f.x, f.y, r * 0.45);
          break;
        }
      }
    }
    this.fx.length = w;

    let pw = 0;
    for (const pop of this.popups) {
      const p = (now - pop.t0) / pop.dur;
      if (p >= 1) {
        pop.text.setVisible(false);
        this.pool.push(pop.text);
        continue;
      }
      this.popups[pw++] = pop;
      const ease = 1 - (1 - p) * (1 - p);
      pop.text.setPosition(pop.x, pop.y - pop.rise * ease);
      pop.text.setAlpha(p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35);
      pop.text.setScale(p < 0.12 ? 0.6 + (p / 0.12) * 0.5 : 1.1 - Math.min(0.1, (p - 0.12) * 0.4));
    }
    this.popups.length = pw;
  }

  destroy(): void {
    this.groundGfx.destroy();
    this.airGfx.destroy();
    for (const p of this.popups) p.text.destroy();
    for (const t of this.pool) t.destroy();
  }
}
