import Phaser from 'phaser';
import { TILE } from '../config';

/** Tipos de partícula (todas usan la textura 'dot' generada en BootScene). */
export type ParticlePreset = 'spark' | 'burst' | 'smoke' | 'chunk' | 'sparkle' | 'ember' | 'flake';

type Cfg = Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;

const PRESETS: Record<ParticlePreset, { cfg: Cfg; depth: number }> = {
  // Chispas rápidas de impacto.
  spark: {
    cfg: { speed: { min: 140, max: 360 }, lifespan: { min: 160, max: 320 }, scale: { start: 0.5, end: 0 }, alpha: { start: 1, end: 0 }, blendMode: 'ADD' },
    depth: 27,
  },
  // Estallido de explosión.
  burst: {
    cfg: { speed: { min: 60, max: 420 }, lifespan: { min: 280, max: 620 }, scale: { start: 1.15, end: 0 }, alpha: { start: 0.95, end: 0 }, blendMode: 'ADD' },
    depth: 27,
  },
  // Humo/polvo lento que se agranda.
  smoke: {
    cfg: { speed: { min: 15, max: 100 }, lifespan: { min: 500, max: 950 }, scale: { start: 1.0, end: 2.6 }, alpha: { start: 0.32, end: 0 } },
    depth: 25,
  },
  // Escombros (cajas rotas, Echo Slam, Fissure).
  chunk: {
    cfg: { speed: { min: 80, max: 300 }, lifespan: { min: 320, max: 700 }, scale: { start: 0.75, end: 0.25 }, alpha: { start: 1, end: 0 } },
    depth: 7,
  },
  // Destellos que suben (gemas, reaparición).
  sparkle: {
    cfg: { speed: { min: 15, max: 90 }, lifespan: { min: 450, max: 850 }, scale: { start: 0.45, end: 0 }, alpha: { start: 1, end: 0 }, gravityY: -140, blendMode: 'ADD' },
    depth: 27,
  },
  // Brasas de estelas (fuego, balas).
  ember: {
    cfg: { speed: { min: 5, max: 55 }, lifespan: { min: 200, max: 450 }, scale: { start: 0.55, end: 0 }, alpha: { start: 0.9, end: 0 }, blendMode: 'ADD' },
    depth: 19,
  },
  // Copos de hielo que caen.
  flake: {
    cfg: { speed: { min: 10, max: 60 }, lifespan: { min: 400, max: 800 }, scale: { start: 0.4, end: 0.05 }, alpha: { start: 0.95, end: 0 }, gravityY: 70, blendMode: 'ADD' },
    depth: 27,
  },
};

/**
 * Emisores de partículas compartidos: cada efecto es un `explode` con el
 * color que corresponda. `quality` reduce la cantidad en celulares.
 */
export class Particles {
  private emitters = new Map<ParticlePreset, Phaser.GameObjects.Particles.ParticleEmitter>();
  quality = 1;

  constructor(scene: Phaser.Scene) {
    for (const [name, p] of Object.entries(PRESETS) as [ParticlePreset, { cfg: Cfg; depth: number }][]) {
      const e = scene.add.particles(0, 0, 'dot', { ...p.cfg, emitting: false });
      e.setDepth(p.depth);
      this.emitters.set(name, e);
    }
  }

  /** Estallido de `count` partículas en (x, y) tiles. */
  emit(preset: ParticlePreset, x: number, y: number, count: number, color: number, spread = 0): void {
    const n = Math.max(1, Math.round(count * this.quality));
    const e = this.emitters.get(preset)!;
    e.setParticleTint(color);
    if (spread <= 0) {
      e.explode(n, x * TILE, y * TILE);
      return;
    }
    // Repartidas al azar dentro de un círculo de radio `spread` (tiles).
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * spread * TILE;
      e.explode(1, x * TILE + Math.cos(a) * d, y * TILE + Math.sin(a) * d);
    }
  }

  /** Partículas repartidas a lo largo de un segmento (tiles). */
  line(preset: ParticlePreset, x1: number, y1: number, x2: number, y2: number, count: number, color: number): void {
    const n = Math.max(1, Math.round(count * this.quality));
    const e = this.emitters.get(preset)!;
    e.setParticleTint(color);
    for (let i = 0; i < n; i++) {
      const t = Math.random();
      e.explode(1, (x1 + (x2 - x1) * t) * TILE, (y1 + (y2 - y1) * t) * TILE);
    }
  }

  destroy(): void {
    for (const e of this.emitters.values()) e.destroy();
    this.emitters.clear();
  }
}
